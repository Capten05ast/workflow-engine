

const mongoose = require("mongoose");

const stepSchema = new mongoose.Schema(
  { nodeId: String, status: String, input: Object, output: Object, error: String },
  { _id: false }
);

const executionSchema = new mongoose.Schema(
  {
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: "Workflow" },
    status: { type: String, default: "running" },
    steps: [stepSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Execution", executionSchema);



