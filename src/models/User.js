


const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true },
    passwordHash: String, // missing for accounts created with Google
    googleId: { type: String, unique: true, sparse: true }, // Google's stable id for the person
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);






