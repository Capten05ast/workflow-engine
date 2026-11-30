


module.exports = async function httpNode(config, context) {
  if (!config.url) throw new Error("HTTP node needs a url");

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
      throw new Error(`HTTP request timed out after ${timeoutMs}ms`);
    }
    throw new Error(`HTTP request failed: ${err.cause?.code || err.message}`);
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  if (!res.ok) throw new Error(`HTTP ${res.status} from ${config.url}`);

  return { status: res.status, body };
};



