


const IORedis = require("ioredis");

const QUEUE_NAME = "workflow-runs";

let lastErrorLog = 0;

// when Redis is down the connection can report an error every second,
// so we print at most one line every 10 seconds
function logRedisError(err) {
  const now = Date.now();
  if (now - lastErrorLog > 10000) {
    lastErrorLog = now;
    console.error("Redis error:", err.message || err.code);
  }
}

// role "worker": waits for Redis as long as it takes (BullMQ needs this)
// role "producer": used by the API. While Redis is down, commands fail at
// once instead of waiting in a hidden queue.
function createConnection(role = "worker") {
  const options =
    role === "producer"
      ? { maxRetriesPerRequest: null, enableOfflineQueue: false }
      : { maxRetriesPerRequest: null };

  const connection = new IORedis(
    process.env.REDIS_URL || "redis://127.0.0.1:6379",
    options
  );
  connection.on("error", logRedisError);
  return connection;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer from Redis after ${ms}ms`)),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// runs a Redis operation, and turns any failure into a clean 503 error
async function guarded(promise, ms = 3000) {
  try {
    return await withTimeout(promise, ms);
  } catch (err) {
    console.error("Queue unavailable:", err.message);
    const failure = new Error("queue is unavailable, try again shortly");
    failure.status = 503;
    throw failure;
  }
}

module.exports = { createConnection, QUEUE_NAME, guarded, logRedisError };




