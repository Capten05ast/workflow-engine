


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

async function main() {
  const body = {
    name: "positions test",
    trigger: { type: "manual" },
    nodes: [
      { id: "n1", type: "log", config: { message: "a" }, position: { x: 10, y: 20 } },
      { id: "n2", type: "log", config: { message: "b" }, position: { x: 300, y: 20.5 } },
    ],
    edges: [{ from: "n1", to: "n2" }],
  };

  const created = await call("POST", "/workflows", body);
  const id = created.data._id;
  check(
    "positions are saved with the nodes",
    created.status === 201 &&
      created.data.nodes[0].position.x === 10 &&
      created.data.nodes[1].position.y === 20.5,
    JSON.stringify(created.data)
  );

  const fetched = await call("GET", `/workflows/${id}`);
  check("positions come back when the workflow is loaded", fetched.data.nodes[1].position.x === 300, JSON.stringify(fetched.data.nodes));

  const moved = {
    ...body,
    nodes: body.nodes.map((n) => (n.id === "n1" ? { ...n, position: { x: 99, y: 98 } } : n)),
  };
  const updated = await call("PUT", `/workflows/${id}`, moved);
  check("positions can be updated", updated.status === 200 && updated.data.nodes[0].position.x === 99, JSON.stringify(updated.data));

  const bad = { ...body, nodes: [{ ...body.nodes[0], position: { x: "left", y: 1 } }, body.nodes[1]] };
  const rejected = await call("POST", "/workflows", bad);
  check("an invalid position is rejected", rejected.status === 400, String(rejected.status));

  const plain = { ...body, nodes: body.nodes.map(({ id: nodeId, type, config }) => ({ id: nodeId, type, config })) };
  const without = await call("POST", "/workflows", plain);
  check("workflows without positions still work", without.status === 201, String(without.status));

  await call("DELETE", `/workflows/${id}`);
  if (without.data && without.data._id) await call("DELETE", `/workflows/${without.data._id}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
});


