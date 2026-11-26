


require("dotenv").config();
const mongoose = require("mongoose");
const Workflow = require("./models/Workflow");
const { runWorkflow } = require("./engine/runWorkflow");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const wf = await Workflow.create({
    name: "GitHub user check",
    trigger: { type: "manual" },
    nodes: [
      { id: "n1", type: "http", config: { url: "https://api.github.com/users/octocat" } },
      {
        id: "n2",
        type: "log",
        config: { message: "User {{n1.output.body.login}} has {{n1.output.body.public_repos}} repos" },
      },
    ],
    edges: [{ from: "n1", to: "n2" }],
  });

  const execution = await runWorkflow(wf._id, {});
  console.log("STATUS:", execution.status);
  console.log(JSON.stringify(execution.steps, null, 2).slice(0, 800));

  await mongoose.disconnect();
}

main();
