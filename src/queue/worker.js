


require("dotenv").config();
const mongoose = require("mongoose");
const { Worker } = require("bullmq");
const { createConnection, QUEUE_NAME, logRedisError } = require("./redis");
const { runWorkflow } = require("../engine/runWorkflow");

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log("Worker: Mongo connected");

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const { workflowId, executionId } = job.data;
      let triggerData = job.data.triggerData || {};

      // jobs made by a cron schedule have no execution yet (the engine
      // creates it), so we also tell the workflow when it was fired
      if (!executionId) {
        triggerData = {
          ...triggerData,
          firedAt: new Date(job.processedOn || Date.now()).toISOString(),
        };
      }

      console.log(
        `Worker: job ${job.id} started (${executionId ? "execution " + executionId : "scheduled run"})`
      );
      try {
        const execution = await runWorkflow(workflowId, triggerData, executionId || null, "cron")
        return { status: execution.status };
      } catch (err) {
        // the workflow or its run was deleted while the job was waiting or running
        const deleted =
          err.name === "DocumentNotFoundError" ||
          err.message === "Execution not found" ||
          (executionId && err.message === "Workflow not found");
        if (deleted) {
          console.log(`Worker: job ${job.id} skipped (${err.message})`);
          return { status: "skipped" };
        }
        throw err;
      }
    },
    { connection: createConnection(), concurrency: 5 }
  );

  worker.on("completed", (job, result) =>
    console.log(`Worker: job ${job.id} done, run ${result.status}`)
  );
  worker.on("failed", (job, err) =>
    console.error(`Worker: job ${job && job.id} failed: ${err.message}`)
  );
  // at most one line every 10 seconds, even while Redis is down
  worker.on("error", logRedisError);

  console.log("Worker: waiting for jobs");

  const shutdown = async () => {
    console.log("Worker: shutting down");
    await worker.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Worker failed to start:", err.message);
  process.exit(1);
});


