


require("dotenv").config();
const mongoose = require("mongoose");
const Usage = require("./models/Usage");
const aiNode = require("./nodes/ai");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const userId = new mongoose.Types.ObjectId();
  try {
    const out = await aiNode(
      { prompt: "In one short sentence, explain what a job queue is.", maxOutputTokens: 200 },
      { userId }
    );
    console.log("model:", out.model);
    console.log("answer:", out.text);
    console.log("tokens:", out.tokens);
  } catch (err) {
    console.error("FAILED:", err.message);
  } finally {
    await Usage.deleteMany({ userId });
    await mongoose.disconnect();
  }
}

main();




