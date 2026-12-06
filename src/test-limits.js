


require("dotenv").config();
const mongoose = require("mongoose");
const Usage = require("./models/Usage");
const User = require("./models/User");
const { reserveUsage, releaseUsage } = require("./nodes/usage");
const emailNode = require("./nodes/email");
const aiNode = require("./nodes/ai");

// dummy values so the checks below never depend on your real .env
process.env.EMAIL_USER = process.env.EMAIL_USER || "sender@example.com";
process.env.EMAIL_APP_PASSWORD = process.env.EMAIL_APP_PASSWORD || "x";
process.env.EMAIL_ALLOW_ANY_RECIPIENT = "false";

let passed = 0;
let failed = 0;

function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name} ${extra}`);
  }
}

// true when fn throws an error whose message contains text
async function rejects(fn, text) {
  try {
    await fn();
    return false;
  } catch (err) {
    return err.message.includes(text);
  }
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const stamp = Date.now();
  const userId = new mongoose.Types.ObjectId();
  const owner = await User.create({ email: `owner-${stamp}@example.com`, passwordHash: "x" });
  const ctx = { userId };

  try {
    console.log("--- daily caps ---");

    const a = await reserveUsage(userId, "email", 2);
    const b = await reserveUsage(userId, "email", 2);
    const c = await reserveUsage(userId, "email", 2);
    check("cap allows exactly the limit", a && b && c === null, `${a} ${b} ${c}`);

    await releaseUsage(userId, "email", a);
    check("releasing gives a unit back", (await reserveUsage(userId, "email", 2)) !== null);

    check("emails and AI calls are counted separately", (await reserveUsage(userId, "ai", 1)) !== null);
    
    const burst = await Promise.all(
      Array.from({ length: 10 }, () => reserveUsage(userId, "burst", 3))
    );
    const through = burst.filter(Boolean).length;
    check("10 parallel requests with a limit of 3: exactly 3 get through", through === 3, `${through} got through`);
    console.log("--- email rules ---");

    const base = { subject: "Hi", text: "Hello" };
    check("no owner is rejected", await rejects(() => emailNode({ ...base, to: "a@example.com" }, {}), "workflow owner"));
    check("no recipient is rejected", await rejects(() => emailNode(base, ctx), "needs a recipient"));
    check("invalid address is rejected", await rejects(() => emailNode({ ...base, to: "not-an-email" }, ctx), "not a valid email"));
    check(
      "more than 5 recipients is rejected",
      await rejects(
        () => emailNode({ ...base, to: ["a", "b", "c", "d", "e", "f"].map((x) => `${x}@example.com`) }, ctx),
        "at most 5"
      )
    );
    check("subject with a line break is rejected", await rejects(() => emailNode({ to: "a@example.com", subject: "a\nb", text: "t" }, ctx), "line breaks"));
    check(
      "sending to someone else is rejected",
      await rejects(() => emailNode({ ...base, to: "someone.else@example.com" }, { userId: owner._id }), "your own account address")
    );

    console.log("--- AI rules ---");

    check("no prompt is rejected", await rejects(() => aiNode({}, ctx), "needs a prompt"));
    check("unknown provider is rejected", await rejects(() => aiNode({ provider: "nope", prompt: "x" }, ctx), "unknown AI provider"));

    const savedModel = process.env.AI_MODEL;
    delete process.env.AI_MODEL;
    check("missing AI_MODEL is rejected", await rejects(() => aiNode({ prompt: "x" }, ctx), "AI_MODEL"));
    if (savedModel) process.env.AI_MODEL = savedModel;
  } finally {
    await Usage.deleteMany({ userId });
    await User.deleteOne({ _id: owner._id });
    await mongoose.disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
}

main();



