


const express = require("express");
const { makeLimiter } = require("./middleware/rateLimits");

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

function startApp(setup) {
  return new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    setup(app);
    const server = app.listen(0, "127.0.0.1", () =>
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` })
    );
  });
}

const post = (base, path, body) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

function loginApp(app) {
  const limiter = makeLimiter({
    windowMs: 60000,
    limit: 3,
    skipSuccessfulRequests: true,
    message: "too many failed attempts",
  });
  app.post("/login", limiter, (req, res) =>
    req.body.ok ? res.json({ ok: true }) : res.status(401).json({ error: "nope" })
  );
}

async function main() {
  const login = await startApp(loginApp);
  const codes = [];
  let last;
  for (let i = 0; i < 4; i++) {
    last = await post(login.base, "/login", { ok: false });
    codes.push(last.status);
  }
  check("the 4th failed attempt is blocked", codes.join(",") === "401,401,401,429", codes.join(","));

  const body = await last.json();
  check(
    "the blocked answer has Retry-After and a JSON error",
    Boolean(last.headers.get("retry-after")) && body.error === "too many failed attempts",
    JSON.stringify(body)
  );

  const fresh = await startApp(loginApp);
  let allOk = true;
  for (let i = 0; i < 6; i++) {
    const r = await post(fresh.base, "/login", { ok: true });
    if (r.status !== 200) allOk = false;
  }
  const afterFail = await post(fresh.base, "/login", { ok: false });
  check("successful requests do not use up the limit", allOk && afterFail.status === 401, `${allOk} ${afterFail.status}`);

  const hooks = await startApp((app) => {
    const limiter = makeLimiter({
      windowMs: 60000,
      limit: 2,
      keyGenerator: (req) => req.params.token,
      message: "slow down",
    });
    app.post("/hook/:token", limiter, (req, res) => res.status(202).json({}));
  });
  const a = [];
  for (let i = 0; i < 3; i++) a.push((await post(hooks.base, "/hook/aaa", {})).status);
  const b = (await post(hooks.base, "/hook/bbb", {})).status;
  check("each webhook token has its own limit", a.join(",") === "202,202,429" && b === 202, `${a.join(",")} ${b}`);

    console.log(`\n${passed} passed, ${failed} failed`);
  for (const s of [login, fresh, hooks]) {
    s.server.closeAllConnections();
    s.server.close();
  }
  process.exitCode = failed ? 1 : 0;
}

main();

