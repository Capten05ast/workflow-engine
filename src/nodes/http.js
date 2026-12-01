


const { NodeError } = require("./errors");

// besides 5xx, these 4xx codes are temporary by nature
const RETRYABLE_STATUS = new Set([408, 429]);

module.exports = async function httpNode(config, context) {
  if (!config.url) throw new NodeError("HTTP node needs a url");

  try {
    new URL(config.url);
  } catch {
    throw new NodeError(`HTTP node url is not valid: ${config.url}`);
  }

  const method = (config.method || "GET").toUpperCase();
  const timeoutMs = Number(config.timeoutMs) || 10000;

  const options = {
    method,
    headers: { ...(config.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  };

  if (config.body && method !== "GET") {
    options.body = JSON.stringify(config.body);
    options.headers["Content-Type"] = "application/json";
  }

  let res;
  let text;
  try {
    res = await fetch(config.url, options);
    text = await res.text();
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new NodeError(`HTTP request timed out after ${timeoutMs}ms`, {
        retryable: true,
      });
    }
    throw new NodeError(
      `HTTP request failed: ${err.cause?.code || err.message}`,
      { retryable: true }
    );
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  if (!res.ok) {
    const retryable = res.status >= 500 || RETRYABLE_STATUS.has(res.status);
    throw new NodeError(`HTTP ${res.status} from ${config.url}`, { retryable });
  }

  return { status: res.status, body };
};


