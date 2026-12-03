


const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true },
    passwordHash: String, // not required, so Google users can exist later
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
