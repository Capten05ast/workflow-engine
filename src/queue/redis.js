


const IORedis = require("ioredis");

const QUEUE_NAME = "workflow-runs";

// BullMQ needs maxRetriesPerRequest: null on its connections
function createConnection() {
  const connection = new IORedis(
    process.env.REDIS_URL || "redis://127.0.0.1:6379",
    { maxRetriesPerRequest: null }
  );
  connection.on("error", (err) => console.error("Redis error:", err.message));
  return connection;
}

module.exports = { createConnection, QUEUE_NAME };




