


require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/User");
const { findOrCreateGoogleUser } = require("./auth/googleAccount");

const BASE = "http://localhost:5000/api";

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

async function failsWith(fn, status) {
  try {
    await fn();
    return false;
  } catch (err) {
    return err.status === status;
  }
}

async function post(path, body) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const stamp = Date.now();
  const subs = [`test-sub-${stamp}-a`, `test-sub-${stamp}-b`, `test-sub-${stamp}-c`];
  const mixedEmail = `Google.User.${stamp}@Example.com`;
  const passwordEmail = `has-password-${stamp}@example.com`;

  try {
    console.log("--- account rules ---");

    const first = await findOrCreateGoogleUser({
      sub: subs[0],
      email: mixedEmail,
      email_verified: true,
      name: "Google User",
    });
    check(
      "a new Google user is created: lowercase email, name, google id, no password",
      first.email === mixedEmail.toLowerCase() &&
        first.name === "Google User" &&
        first.googleId === subs[0] &&
        !first.passwordHash,
      JSON.stringify(first)
    );

    const again = await findOrCreateGoogleUser({
      sub: subs[0],
      email: mixedEmail,
      email_verified: true,
    });
    const copies = await User.countDocuments({ googleId: subs[0] });
    check("signing in again gives the same user, no duplicate", String(again._id) === String(first._id) && copies === 1, `${copies} copies`);

    const renamed = await findOrCreateGoogleUser({
      sub: subs[0],
      email: `new-address-${stamp}@example.com`,
      email_verified: true,
    });
    check("the same Google account still matches after an email change", String(renamed._id) === String(first._id));

    check(
      "an unverified Google email is refused",
      await failsWith(
        () => findOrCreateGoogleUser({ sub: subs[1], email: `unverified-${stamp}@example.com`, email_verified: false }),
        401
      )
    );

    await User.create({ email: passwordEmail, passwordHash: "not-a-real-hash" });
    const blocked = await failsWith(
      () => findOrCreateGoogleUser({ sub: subs[2], email: passwordEmail, email_verified: true }),
      409
    );
    const untouched = await User.findOne({ email: passwordEmail });
    check(
      "an email that already has a password account is refused and left untouched",
      blocked && untouched.passwordHash === "not-a-real-hash" && !untouched.googleId,
      JSON.stringify(untouched)
    );

    console.log("--- the route ---");

    const missing = await post("/auth/google", {});
    check("a request without a credential gets 400", missing.status === 400, String(missing.status));

    const garbage = await post("/auth/google", { credential: "aaaa.bbbb.cccc-this-is-not-a-real-google-token" });
    const expected = process.env.GOOGLE_CLIENT_ID ? 401 : 503;
    check("a fake credential is rejected", garbage.status === expected, `${garbage.status} (expected ${expected})`);

    const login = await post("/auth/login", { email: first.email, password: "anything-12345" });
    check("a Google only account cannot log in with a password", login.status === 401, String(login.status));
  } finally {
    await User.deleteMany({
      $or: [
        { googleId: { $in: subs } },
        { email: { $in: [mixedEmail.toLowerCase(), passwordEmail] } },
      ],
    });
    await mongoose.disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
});




