

require("dotenv").config();
const http = require("http");

const PORT = Number(process.env.PORT) || 5000;
const ALLOWED = (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",")[0].trim();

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

function request(method, path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: PORT, path, method, headers },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
      }
    );
    req.on("error", reject);
    req.end();
  });
}

async function main() {
  const preflight = await request("OPTIONS", "/api/workflows", {
    Origin: ALLOWED,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,content-type",
  });
  check(
    "preflight from the allowed origin is accepted",
    preflight.status === 204 &&
      preflight.headers["access-control-allow-origin"] === ALLOWED &&
      /authorization/i.test(preflight.headers["access-control-allow-headers"] || ""),
    JSON.stringify(preflight)
  );

  const other = await request("OPTIONS", "/api/workflows", {
    Origin: "http://evil.example.com",
    "Access-Control-Request-Method": "POST",
  });
  check("preflight from another origin gets no permission", !other.headers["access-control-allow-origin"], JSON.stringify(other.headers));

  const normal = await request("GET", "/health", { Origin: ALLOWED });
  check(
    "normal requests from the allowed origin carry the header",
    normal.status === 200 && normal.headers["access-control-allow-origin"] === ALLOWED,
    JSON.stringify(normal)
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
});

