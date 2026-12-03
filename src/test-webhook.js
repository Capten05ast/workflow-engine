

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

async function call(method, path, body, rawBody) {
  const url = path.startsWith("http") ? path : BASE + path;
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody !== undefined ? rawBody : body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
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
  const wfBody = {
    name: "webhook test",
    trigger: { type: "webhook" },
    nodes: [
      {
        id: "n1",
        type: "log",
        config: { message: "Hello {{trigger.body.name}} from {{trigger.query.source}}" },
      },
    ],
    edges: [],
  };

  const created = await call("POST", "/workflows", wfBody);
  const id = created.data._id;
  const url = created.data.webhookUrl;
  const token = created.data.webhookToken;
  check(
    "webhook workflow gets a secret token and url",
    created.status === 201 && typeof token === "string" && token.length === 48 && url.endsWith(token),
    JSON.stringify(created.data)
  );

  const fired = await call("POST", `${url}?source=test`, { name: "Aditya" });
  check("webhook call is accepted and queued", fired.status === 202 && fired.data.status === "queued", JSON.stringify(fired));

  const finished = await waitForRun(fired.data.executionId);
  check(
    "request body and query reach the templates",
    finished.status === "success" && finished.steps[0].output.message === "Hello Aditya from test",
    JSON.stringify(finished.steps)
  );

  const wrong = await call("POST", `${BASE}/webhooks/not-a-real-token`, { name: "x" });
  check("unknown token gets 404", wrong.status === 404, String(wrong.status));

  const broken = await call("POST", url, undefined, "{bad json");
  check("broken JSON gets 400", broken.status === 400, String(broken.status));

  await call("PUT", `/workflows/${id}`, { ...wfBody, active: false });
  const inactive = await call("POST", url, { name: "x" });
  check("inactive workflow gets 409", inactive.status === 409, String(inactive.status));

  await call("PUT", `/workflows/${id}`, { ...wfBody, trigger: { type: "manual" }, active: true });
  const fetched = await call("GET", `/workflows/${id}`);
  const afterSwitch = await call("POST", url, { name: "x" });
  check(
    "switching to manual removes the token and the old url stops working",
    fetched.data.webhookToken === undefined && afterSwitch.status === 404,
    `token ${fetched.data.webhookToken} status ${afterSwitch.status}`
  );

  const badType = await call("POST", "/workflows", { ...wfBody, trigger: { type: "cron" } });
  check("unknown trigger type is rejected", badType.status === 400, String(badType.status));

  await call("DELETE", `/workflows/${id}`);
  console.log(`\n${passed} passed, ${failed} failed`);
}

main();





