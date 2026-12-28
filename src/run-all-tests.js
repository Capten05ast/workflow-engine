


const { spawnSync } = require("child_process");

// name, plus text that must appear in the output for tests that have no summary line
const tests = [
  { name: "test-edge" },
  { name: "test-retry" },
  { name: "test-ratelimit" },
  { name: "test-cors" },
  { name: "test-positions" },
  { name: "test-executions" },
  { name: "test-limits" },
  { name: "test-auth" },
  { name: "test-google" },
  {
    name: "test-api",
    mustInclude: ["run finished: success", "3 parallel runs: success, success, success", "delete: 200"],
  },
  { name: "test-webhook" },
  { name: "test-queue-retry", mustInclude: ["PASS  retries work inside the worker"] },
  { name: "test-cron" },
];

let red = 0;

for (const t of tests) {
  const started = Date.now();
  process.stdout.write(`${t.name.padEnd(18)} `);

  const r = spawnSync(process.execPath, [`src/${t.name}.js`], {
    encoding: "utf8",
    timeout: 180000,
  });
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  const summary = out.match(/(\d+) passed, (\d+) failed/);
  const problems = [];
  if (r.status === null) problems.push("timed out or crashed");
  if (/^FAIL/m.test(out)) problems.push("a FAIL line");
  if (/FAILED:|TypeError|ECONNREFUSED/.test(out)) problems.push("an error (is the API running?)");
  if (summary && Number(summary[2]) > 0) problems.push(`${summary[2]} failed`);
  for (const text of t.mustInclude || []) {
    if (!out.includes(text)) problems.push(`missing "${text}"`);
  }

  if (problems.length) {
    red++;
    console.log(`RED   (${seconds}s) ${problems.join(", ")}`);
  } else {
    console.log(`OK    (${seconds}s) ${summary ? summary[0] : "checked"}`);
  }
}

console.log(red ? `\n${red} suite(s) need a look` : "\nall suites are green");
process.exitCode = red ? 1 : 0;


