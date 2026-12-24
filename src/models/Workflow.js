


const mongoose = require("mongoose");

const nodeSchema = new mongoose.Schema(
  { id: String, type: String, config: Object, position: { x: Number, y: Number } },
  { _id: false }
);

const edgeSchema = new mongoose.Schema(
  { from: String, to: String, label: String },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    userId: mongoose.Schema.Types.ObjectId,
    name: { type: String, required: true },
    trigger: {
      type: { type: String, default: "manual" },
      config: Object,
    },
    // secret part of the webhook URL (only set when trigger type is "webhook")
    webhookToken: { type: String, unique: true, sparse: true },
    nodes: [nodeSchema],
    edges: [edgeSchema],
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Workflow", workflowSchema);

