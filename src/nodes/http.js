

module.exports = async function httpNode(config, context) {
  if (!config.url) throw new Error("HTTP node needs a url");

  const method = (config.method || "GET").toUpperCase();
  const options = { method, headers: config.headers || {} };

  if (config.body && method !== "GET") {
    options.body = JSON.stringify(config.body);
    options.headers["Content-Type"] = "application/json";
  }

  const res = await fetch(config.url, options);
  const text = await res.text();

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  if (!res.ok) throw new Error(`HTTP ${res.status} from ${config.url}`);

  return { status: res.status, body };
};




