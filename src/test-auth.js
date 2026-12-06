


require("dotenv").config();
const jwt = require("jsonwebtoken");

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
  const stamp = Date.now();
  const emailA = `alice-${stamp}@example.com`;
  const emailB = `bob-${stamp}@example.com`;
  const password = "correct-horse-battery";

  console.log("--- register and login ---");

  let r = await call("POST", "/auth/register", { body: { email: emailA, password, name: "Alice" } });
  const tokenA = r.data && r.data.token;
  const idA = r.data && r.data.user && r.data.user.id;
  check(
    "register returns a token and no password data",
    r.status === 201 && typeof tokenA === "string" && !JSON.stringify(r.data).includes("assword"),
    JSON.stringify(r.data)
  );

  r = await call("POST", "/auth/register", { body: { email: emailB, password } });
  const tokenB = r.data.token;

  r = await call("POST", "/auth/register", { body: { email: emailA, password } });
  check("duplicate email gets 409", r.status === 409, String(r.status));

  r = await call("POST", "/auth/register", { body: { email: `x-${stamp}@example.com`, password: "short" } });
  check("short password gets 400", r.status === 400, String(r.status));

  r = await call("POST", "/auth/register", { body: { email: "not-an-email", password } });
  check("invalid email gets 400", r.status === 400, String(r.status));

  r = await call("POST", "/auth/login", { body: { email: emailA, password } });
  check("login works", r.status === 200 && typeof r.data.token === "string", JSON.stringify(r.data));

  const wrongPw = await call("POST", "/auth/login", { body: { email: emailA, password: "wrong-password-1" } });
  const noUser = await call("POST", "/auth/login", { body: { email: `nobody-${stamp}@example.com`, password } });
  check(
    "wrong password and unknown email give the same 401",
    wrongPw.status === 401 && noUser.status === 401 && wrongPw.data.error === noUser.data.error,
    `${wrongPw.status} ${noUser.status}`
  );

  console.log("--- token checks ---");

  r = await call("GET", "/auth/me", { token: tokenA });
  check("/me works with a valid token", r.status === 200 && r.data.user.email === emailA, JSON.stringify(r.data));

  r = await call("GET", "/workflows");
  check("no token gets 401", r.status === 401, String(r.status));

  r = await call("GET", "/workflows", { token: "garbage.token.value" });
  check("garbage token gets 401", r.status === 401, String(r.status));

  const expired = jwt.sign(
    { sub: idA, exp: Math.floor(Date.now() / 1000) - 10 },
    process.env.JWT_SECRET
  );
  r = await call("GET", "/workflows", { token: expired });
  check("expired token gets 401", r.status === 401, String(r.status));

  const forged = jwt.sign({ sub: idA }, "x".repeat(40));
  r = await call("GET", "/workflows", { token: forged });
  check("token signed with a wrong secret gets 401", r.status === 401, String(r.status));

  console.log("--- ownership ---");

  const wfBody = {
    name: "alice workflow",
    trigger: { type: "webhook" },
    nodes: [{ id: "n1", type: "log", config: { message: "hello" } }],
    edges: [],
  };
  const created = await call("POST", "/workflows", { token: tokenA, body: wfBody });
  const wfId = created.data._id;

  const listB = await call("GET", "/workflows", { token: tokenB });
  check("another user's list does not show my workflow", listB.status === 200 && listB.data.length === 0, JSON.stringify(listB.data));

  const attempts = await Promise.all([
    call("GET", `/workflows/${wfId}`, { token: tokenB }),
    call("PUT", `/workflows/${wfId}`, { token: tokenB, body: wfBody }),
    call("DELETE", `/workflows/${wfId}`, { token: tokenB }),
    call("POST", `/workflows/${wfId}/run`, { token: tokenB, body: {} }),
    call("GET", `/workflows/${wfId}/executions`, { token: tokenB }),
  ]);
  check(
    "another user gets 404 on get, put, delete, run and executions",
    attempts.every((a) => a.status === 404),
    attempts.map((a) => a.status).join(",")
  );

  const run = await call("POST", `/workflows/${wfId}/run`, { token: tokenA, body: {} });
  const execId = run.data.executionId;

  const execB = await call("GET", `/executions/${execId}`, { token: tokenB });
  check("another user cannot read my execution", execB.status === 404, String(execB.status));

  const execA = await call("GET", `/executions/${execId}`, { token: tokenA });
  check("the owner can read their execution", execA.status === 200, String(execA.status));

  const hook = await fetch(created.data.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hi: 1 }),
  });
  check("webhooks still work without login", hook.status === 202, String(hook.status));

  await call("DELETE", `/workflows/${wfId}`, { token: tokenA });

  console.log(`\n${passed} passed, ${failed} failed`);
}

main();


