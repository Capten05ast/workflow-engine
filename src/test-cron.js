

require("./test-auth-setup");
require("dotenv").config();
const { workflowQueue } = require("./queue/queue");
const { schedulerId } = require("./triggers/cron");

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
  return { status: res.status, data: await res.json() };
}

const hasSchedule = async (workflowId) =>
  Boolean(await workflowQueue.getJobScheduler(schedulerId(workflowId)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cronBody(name, config) {
  return {
    name,
    trigger: { type: "cron", config },
    nodes: [
      {
        id: "n1",
        type: "log",
        config: { message: "tick at {{trigger.firedAt}} from {{trigger.source}}" },
      },
    ],
    edges: [],
  };
}

async function main() {
  console.log("--- validation ---");

  let r = await call("POST", "/workflows", cronBody("bad", { pattern: "not a cron" }));
  check("invalid pattern is rejected", r.status === 400, JSON.stringify(r.data));

  r = await call("POST", "/workflows", cronBody("bad", { pattern: "* * * * * *" }));
  check("schedule faster than 1 minute is rejected", r.status === 400 && JSON.stringify(r.data).includes("1 minute"), JSON.stringify(r.data));

  r = await call("POST", "/workflows", cronBody("bad", {}));
  check("missing pattern is rejected", r.status === 400, JSON.stringify(r.data));

  r = await call("POST", "/workflows", cronBody("bad", { pattern: "* * * * *", tz: "Not/AZone" }));
  check("unknown timezone is rejected", r.status === 400, JSON.stringify(r.data));

  console.log("--- schedule lifecycle ---");

  const body = cronBody("cron test", { pattern: "* * * * *", tz: "Asia/Kolkata" });
  r = await call("POST", "/workflows", body);
  const id = r.data._id;
  check("valid cron workflow is created and scheduled", r.status === 201 && (await hasSchedule(id)), `status ${r.status}`);

  await call("PUT", `/workflows/${id}`, { ...body, active: false });
  check("deactivating removes the schedule", !(await hasSchedule(id)));

  await call("PUT", `/workflows/${id}`, { ...body, active: true });
  check("activating adds it back", await hasSchedule(id));

  await call("PUT", `/workflows/${id}`, { ...body, trigger: { type: "manual" } });
  check("switching to manual removes the schedule", !(await hasSchedule(id)));

  await call("PUT", `/workflows/${id}`, body);
  check("switching back to cron adds it again", await hasSchedule(id));

  console.log("--- waiting for the schedule to fire (up to 80s) ---");

  let execution = null;
  const start = Date.now();
  while (Date.now() - start < 80000) {
    const list = await call("GET", `/workflows/${id}/executions`);
    if (list.data.length > 0 && list.data[0].status !== "running") {
      execution = (await call("GET", `/executions/${list.data[0]._id}`)).data;
      break;
    }
    await sleep(2000);
  }
  const message = execution && execution.steps[0] && execution.steps[0].output.message;
  check(
    "scheduled run happened and got firedAt and source",
    execution && execution.status === "success" && /^tick at \d{4}-\d{2}-\d{2}T[\d:.]+Z from cron$/.test(message),
    String(message)
  );

  await call("DELETE", `/workflows/${id}`);
  check("deleting the workflow removes the schedule", !(await hasSchedule(id)));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(0);
}

main();


