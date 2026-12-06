


require("dotenv").config();

const BASE = "http://localhost:5000/api";
const PASSWORD = "demo-password-123";

async function call(method, path, { token, body } = {}) {
  const res = await fetch(path.startsWith("http") ? path : BASE + path, {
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
  const email = process.env.EMAIL_USER;
  if (!email) throw new Error("EMAIL_USER is not set in .env");

  // the account owner's own address is the only allowed recipient by default
  let auth = await call("POST", "/auth/register", { body: { email, password: PASSWORD } });
  if (auth.status === 409) auth = await call("POST", "/auth/login", { body: { email, password: PASSWORD } });
  const token = auth.data && auth.data.token;
  if (!token) throw new Error("could not log in: " + JSON.stringify(auth.data));

  const created = await call("POST", "/workflows", {
    token,
    body: {
      name: "AI summary by email",
      trigger: { type: "webhook" },
      nodes: [
        {
          id: "n1",
          type: "ai",
          config: {
            system: "You write brief, neutral summaries.",
            prompt: "Summarize this in two short sentences:\n\n{{trigger.body.text}}",
          },
        },
        {
          id: "n2",
          type: "email",
          config: { to: email, subject: "Your summary", text: "Summary:\n\n{{n1.output.text}}" },
        },
      ],
      edges: [{ from: "n1", to: "n2" }],
    },
  });
  if (created.status !== 201) throw new Error("create failed: " + JSON.stringify(created.data));
  console.log("webhook url:", created.data.webhookUrl);

  const fired = await call("POST", created.data.webhookUrl, {
    body: {
      text: "A job queue holds tasks in a waiting line. Workers take tasks from the line and run them, so the main app never has to wait for slow work to finish.",
    },
  });
  console.log("webhook call:", fired.status, fired.data);

  let run = null;
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const r = await call("GET", `/executions/${fired.data.executionId}`, { token });
    if (r.data.status === "success" || r.data.status === "failed") {
      run = r.data;
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!run) throw new Error("run did not finish in time (is the worker running?)");

  console.log("run:", run.status, run.error || "");
  for (const s of run.steps) {
    console.log(`  ${s.nodeId} ${s.type} ${s.status} attempts=${s.attempts} ${s.error || ""}`);
  }
  const ai = run.steps[0] && run.steps[0].output;
  if (ai) console.log("AI summary:", ai.text);
  console.log("Check the inbox of", email);

  if (!process.argv.includes("--keep")) {
    await call("DELETE", `/workflows/${created.data._id}`, { token });
    console.log("(workflow deleted, run with --keep to keep it)");
  }
}

main().catch((err) => {
  console.error("FAILED:", err.message);
});



