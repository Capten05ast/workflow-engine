


const { Queue } = require("bullmq");
const { createConnection, QUEUE_NAME, guarded, logRedisError } = require("./redis");
const Execution = require("../models/Execution");

const workflowQueue = new Queue(QUEUE_NAME, {
  connection: createConnection("producer"),
  defaultJobOptions: {
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 500 },
  },
});

// without a listener, an error event could crash the process.
// logRedisError prints at most one line every 10 seconds.
workflowQueue.on("error", logRedisError);

// a small connection of its own, only used for health checks
const healthConnection = createConnection("producer");

// creates the Execution record first (status "queued"), then adds the job,
// so the client gets an execution id to track right away
async function enqueueRun(workflowId, triggerData = {}, source = "manual") {
  const execution = await Execution.create({
    workflowId,
    status: "queued",
    source,
    steps: [],
  });

  try {
    await guarded(
      workflowQueue.add("run", {
        workflowId: String(workflowId),
        triggerData,
        executionId: String(execution._id),
      })
    );
  } catch (err) {
    execution.status = "failed";
    execution.error = `could not enqueue: ${err.message}`;
    await execution.save();
    throw err;
  }

  return execution;
}

// used by /ready: throws when Redis does not answer
async function pingRedis() {
  await guarded(healthConnection.ping(), 2000);
}

module.exports = { workflowQueue, enqueueRun, pingRedis };




