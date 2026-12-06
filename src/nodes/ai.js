


const { NodeError } = require("./errors");
const { reserveUsage, releaseUsage } = require("./usage");

const MAX_PROMPT = 20000;
const RETRYABLE_STATUS = new Set([408, 429]);

async function callGemini({ model, prompt, system, maxOutputTokens, temperature, timeoutMs }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new NodeError("GEMINI_API_KEY is not set on the server");

  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens },
  };
  if (temperature !== undefined) body.generationConfig.temperature = temperature;
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  let res;
  let data;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    data = await res.json().catch(() => ({}));
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new NodeError(`AI request timed out after ${timeoutMs}ms`, { retryable: true });
    }
    throw new NodeError(`AI request failed: ${err.cause?.code || err.message}`, { retryable: true });
  }

  if (!res.ok) {
    const message = (data.error && data.error.message) || `HTTP ${res.status}`;
    const retryable = res.status >= 500 || RETRYABLE_STATUS.has(res.status);
    throw new NodeError(`Gemini error ${res.status}: ${message}`, { retryable });
  }

  const candidate = data.candidates && data.candidates[0];
  const parts = candidate && candidate.content && candidate.content.parts;
  const text = parts ? parts.map((p) => p.text || "").join("") : "";
  if (!text.trim()) {
    const reason =
      (data.promptFeedback && data.promptFeedback.blockReason) ||
      (candidate && candidate.finishReason) ||
      "unknown";
    throw new NodeError(`Gemini returned no text (reason: ${reason})`);
  }

  const usage = data.usageMetadata || {};
  return {
    text,
    model,
    tokens: { input: usage.promptTokenCount, output: usage.candidatesTokenCount },
  };
}

// one function per provider, adding another provider means adding one here
const providers = { gemini: callGemini };

// config: { prompt, system?, maxOutputTokens?, temperature?, timeoutMs?, provider? }
module.exports = async function aiNode(config, context) {
  const provider = String(config.provider || "gemini").toLowerCase();
  const call = providers[provider];
  if (!call) throw new NodeError(`unknown AI provider "${provider}"`);

  const prompt = String(config.prompt ?? "").trim();
  if (!prompt) throw new NodeError("AI node needs a prompt");
  if (prompt.length > MAX_PROMPT) throw new NodeError(`AI prompt is longer than ${MAX_PROMPT} characters`);

  // the server decides the model, a workflow cannot pick an expensive one
  const model = process.env.AI_MODEL;
  if (!model) throw new NodeError("AI_MODEL is not set on the server, so the AI node needs a model");

  if (!context.userId) throw new NodeError("AI node needs a workflow owner");

  const limit = Number(process.env.AI_DAILY_LIMIT) || 50;
  const day = await reserveUsage(context.userId, "ai", limit);
  if (!day) throw new NodeError(`daily AI limit reached (${limit} per day)`);

  try {
    return await call({
      model,
      prompt,
      system: config.system ? String(config.system) : undefined,
      maxOutputTokens: Math.min(Math.max(Number(config.maxOutputTokens) || 1024, 1), 2048),
      temperature:
        config.temperature !== undefined
          ? Math.min(Math.max(Number(config.temperature) || 0, 0), 2)
          : undefined,
      timeoutMs: Number(config.timeoutMs) || 30000,
    });
  } catch (err) {
    await releaseUsage(context.userId, "ai", day);
    throw err;
  }
};


