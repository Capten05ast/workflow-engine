


require("dotenv").config();
const mongoose = require("mongoose");
const Usage = require("./models/Usage");

// smoke test only: allow sending to the sender address itself
process.env.EMAIL_ALLOW_ANY_RECIPIENT = "true";
const emailNode = require("./nodes/email");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const userId = new mongoose.Types.ObjectId();
  try {
    const out = await emailNode(
      {
        to: process.env.EMAIL_USER,
        subject: "Workflow engine smoke test",
        text: `If you can read this, the email node works.\nSent at ${new Date().toISOString()}`,
      },
      { userId }
    );
    console.log("sent:", out);
    console.log("Now check the inbox of", process.env.EMAIL_USER, "(and the spam folder)");
  } catch (err) {
    console.error("FAILED:", err.message);
  } finally {
    await Usage.deleteMany({ userId });
    await mongoose.disconnect();
  }
}

main();

