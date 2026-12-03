


require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const { resyncSchedules } = require("./triggers/cron");

const app = express();
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/workflows", require("./routes/workflows"));
app.use("/api/executions", require("./routes/executions"));
app.use("/api/webhooks", require("./routes/webhooks"));

app.use((req, res) => res.status(404).json({ error: "route not found" }));

// client mistakes (like broken JSON) keep their 4xx code, the rest is a 500
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message });
});

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("Mongo connected");
    app.listen(process.env.PORT, () =>
      console.log(`Server on ${process.env.PORT}`)
    );
    // re-create cron schedules in Redis (safe to repeat), without blocking startup
    resyncSchedules().catch((err) =>
      console.error("Cron sync failed:", err.message)
    );
  })
  .catch((err) => console.error("Mongo error:", err.message));

