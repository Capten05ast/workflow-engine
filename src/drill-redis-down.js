


const BASE = "http://localhost:5000";
const EMAIL = "drill-user@example.com";
const PASSWORD = "drill-password-123";

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

async function main() {
  let auth = await call("POST", "/api/auth/register", { body: { email: EMAIL, password: PASSWORD } });
  if (auth.status === 409) auth = await call("POST", "/api/auth/login", { body: { email: EMAIL, password: PASSWORD } });
  const token = auth.data && auth.data.token;
  if (!token) throw new Error("could not log in: " + JSON.stringify(auth.data));

  // one workflow is reused across the three drill runs
  const list = await call("GET", "/api/workflows", { token });
  let wf = list.data.find((w) => w.name === "redis drill");

  if (process.argv.includes("--cleanup")) {
    if (wf) await call("DELETE", `/api/workflows/${wf._id}`, { token });
    console.log("drill workflow deleted");
    return;
  }

  if (!wf) {
    const created = await call("POST", "/api/workflows", {
      token,
      body: {
        name: "redis drill",
        trigger: { type: "manual" },
        nodes: [{ id: "n1", type: "log", config: { message: "drill run" } }],
        edges: [],
      },
    });
    console.log("create workflow (needs no Redis):", created.status);
    wf = created.data;
  }

  const ready = await call("GET", "/ready");
  console.log("ready:", ready.status, JSON.stringify(ready.data));

  const t0 = Date.now();
  const run = await call("POST", `/api/workflows/${wf._id}/run`, { token, body: {} });
  console.log(`run: ${run.status} in ${Date.now() - t0}ms`, JSON.stringify(run.data));

  if (run.status === 202) {
    const start = Date.now();
    while (Date.now() - start < 30000) {
      const r = await call("GET", `/api/executions/${run.data.executionId}`, { token });
      if (r.data.status === "success" || r.data.status === "failed") {
        console.log("run finished:", r.data.status);
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  const executions = await call("GET", `/api/workflows/${wf._id}/executions`, { token });
  const counts = {};
  for (const e of executions.data) counts[e.status] = (counts[e.status] || 0) + 1;
  console.log("all runs of this workflow:", JSON.stringify(counts));
}

main().catch((err) => {
  console.error("FAILED:", err.message, err.cause ? err.cause.code : "");
});

