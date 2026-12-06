

const mongoose = require("mongoose");

// how many emails / AI calls a user has used on one day (UTC)
const usageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    day: { type: String, required: true }, // like "2026-12-04"
    kind: { type: String, required: true }, // "email" or "ai"
    count: { type: Number, default: 0 },
  },
  { timestamps: true }
);

usageSchema.index({ userId: 1, day: 1, kind: 1 }, { unique: true });

module.exports = mongoose.model("Usage", usageSchema);


