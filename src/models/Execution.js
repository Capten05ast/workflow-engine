


const mongoose = require("mongoose");

const stepSchema = new mongoose.Schema(
  {
    nodeId: String,
    type: String,
    status: String,
    attempts: Number,
    input: Object,
    output: Object,
    error: String,
    durationMs: Number,
  },
  { _id: false }
);

const executionSchema = new mongoose.Schema(
  {
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: "Workflow" },
    status: { type: String, default: "running" },
    source: String, // "manual", "webhook" or "cron"
    error: String,
    durationMs: Number,
    steps: [stepSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Execution", executionSchema);
