


require("./test-auth-setup");

const BASE = "http://localhost:5000/api";

let passed = 0;
let failed = 0;

function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name} ${extra}`);
  }
}

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

async function waitForRun(executionId, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { data } = await call("GET", `/executions/${executionId}`);
    if (data.status === "success" || data.status === "failed") return data;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("run did not finish in time (is the worker running?)");
}

async function main() {
  const created = await call("POST", "/workflows", {
    name: "executions test",
    trigger: { type: "webhook" },
    nodes: [{ id: "n1", type: "log", config: { message: "Hello {{trigger.body.name}}" } }],
    edges: [],
  });
  const id = created.data._id;

  const manual = await call("POST", `/workflows/${id}/run`, { name: "Aditya" });
  const manualRun = await waitForRun(manual.data.executionId);
  check(
    "a manual run sees its data as trigger.body",
    manualRun.status === "success" && manualRun.steps[0].output.message === "Hello Aditya",
    JSON.stringify(manualRun.steps)
  );
  check("manual runs are marked as manual", manualRun.source === "manual", String(manualRun.source));

  const hook = await fetch(created.data.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Hook" }),
  });
  const hookData = await hook.json();
  const hookRun = await waitForRun(hookData.executionId);
  check(
    "webhook runs are marked as webhook",
    hookRun.source === "webhook" && hookRun.steps[0].output.message === "Hello Hook",
    JSON.stringify(hookRun)
  );

  const list = await call("GET", `/workflows/${id}/executions`);
  const first = list.data[0];
  check(
    "the history list is light: steps without input and output, newest first",
    list.status === 200 &&
      list.data.length === 2 &&
      first.source === "webhook" &&
      first.steps[0].nodeId === "n1" &&
      first.steps[0].status === "success" &&
      first.steps[0].input === undefined &&
      first.steps[0].output === undefined,
    JSON.stringify(first)
  );

  const one = await call("GET", `/workflows/${id}/executions?limit=1`);
  check("the limit option works", one.data.length === 1, String(one.data.length));

  const detail = await call("GET", `/executions/${manual.data.executionId}`);
  check(
    "one run still has its full input and output",
    Boolean(detail.data.steps[0].input) && Boolean(detail.data.steps[0].output),
    JSON.stringify(detail.data.steps)
  );

  await call("DELETE", `/workflows/${id}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
});





