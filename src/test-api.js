


const BASE = "http://localhost:5000/api";

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

async function main() {
  const created = await call("POST", "/workflows", {
    name: "API test",
    trigger: { type: "manual" },
    nodes: [
      { id: "n1", type: "http", config: { url: "https://api.github.com/users/octocat" } },
      { id: "n2", type: "log", config: { message: "Hello {{n1.output.body.login}}" } },
    ],
    edges: [{ from: "n1", to: "n2" }],
  });
  console.log("create:", created.status);
  const id = created.data._id;

  const run = await call("POST", `/workflows/${id}/run`, {});
  console.log("run:", run.status, run.data.status, `${run.data.durationMs}ms`);

  const history = await call("GET", `/workflows/${id}/executions`);
  console.log("history count:", history.data.length);

  const bad = await call("POST", "/workflows", { name: "", nodes: [{ id: "x", type: "nope" }] });
  console.log("invalid workflow:", bad.status, bad.data.errors);

  const badId = await call("GET", "/workflows/123");
  console.log("bad id:", badId.status);

  const del = await call("DELETE", `/workflows/${id}`);
  console.log("delete:", del.status, del.data);
}

main();