

require("./test-auth-setup");
const http = require("http");

const BASE = "http://localhost:5000/api";

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

async function waitForRun(executionId, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { data } = await call("GET", `/executions/${executionId}`);
    if (data.status === "success" || data.status === "failed") return data;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("run did not finish in time (is the worker running?)");
}

async function main() {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits++;
    if (hits <= 2) {
      res.statusCode = 503;
      return res.end("busy");
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/data`;

  const created = await call("POST", "/workflows", {
    name: "queue retry test",
    trigger: { type: "manual" },
    nodes: [{ id: "n1", type: "http", config: { url, retryDelayMs: 200 } }],
    edges: [],
  });
  const id = created.data._id;

  const run = await call("POST", `/workflows/${id}/run`, {});
  console.log("run accepted:", run.status, run.data.status);

  const finished = await waitForRun(run.data.executionId);
  console.log("run finished:", finished.status);
  console.log("step attempts:", finished.steps[0].attempts);
  console.log("server was called:", hits, "times");

  const ok =
    finished.status === "success" &&
    finished.steps[0].attempts === 3 &&
    hits === 3;
  console.log(ok ? "PASS  retries work inside the worker" : "FAIL  something is off");

  await call("DELETE", `/workflows/${id}`);
  server.closeAllConnections();
  server.close();
}

main();


