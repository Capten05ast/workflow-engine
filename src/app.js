


require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const mongoose = require("mongoose");
const { resyncSchedulesWithRetry } = require("./triggers/cron");
const { pingRedis } = require("./queue/queue");

const app = express();
// app.use(helmet());
app.use(helmet());
app.use(
  cors({
    origin: (process.env.CLIENT_ORIGIN || "http://localhost:5173")
      .split(",")
      .map((o) => o.trim()),
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);
app.use(express.json());

// alive: the process is running
app.get("/health", (req, res) => res.json({ ok: true }));

// ready: the database and the queue both answer
app.get("/ready", async (req, res) => {
  const mongo = mongoose.connection.readyState === 1;
  let redis = false;
  try {
    await pingRedis();
    redis = true;
  } catch {}
  const ok = mongo && redis;
  res.status(ok ? 200 : 503).json({ ok, mongo, redis });
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/workflows", require("./routes/workflows"));
app.use("/api/executions", require("./routes/executions"));
app.use("/api/webhooks", require("./routes/webhooks"));

app.use((req, res) => res.status(404).json({ error: "route not found" }));

// client mistakes keep their 4xx code, "queue unavailable" is a 503,
// everything else is a generic 500 (details go to the log, not to the client)
app.use((err, req, res, next) => {
  const status =
    err.status >= 400 && err.status < 500 ? err.status : err.status === 503 ? 503 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? "internal server error" : err.message,
  });
});

let server;

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 10000).unref();
  if (server) {
    server.closeIdleConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("Mongo connected");
    server = app.listen(process.env.PORT, () =>
      console.log(`Server on ${process.env.PORT}`)
    );
    // re-create cron schedules in Redis (keeps retrying until Redis answers)
    resyncSchedulesWithRetry();
  })
  .catch((err) => console.error("Mongo error:", err.message));

  