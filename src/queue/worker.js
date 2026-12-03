


require("dotenv").config();
const mongoose = require("mongoose");
const { Worker } = require("bullmq");
const { createConnection, QUEUE_NAME } = require("./redis");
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
      const execution = await runWorkflow(workflowId, triggerData, executionId || null);
      return { status: execution.status };
    },
    { connection: createConnection(), concurrency: 5 }
  );

  worker.on("completed", (job, result) =>
    console.log(`Worker: job ${job.id} done, run ${result.status}`)
  );
  worker.on("failed", (job, err) =>
    console.error(`Worker: job ${job && job.id} failed: ${err.message}`)
  );
  worker.on("error", (err) => console.error("Worker error:", err.message));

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

