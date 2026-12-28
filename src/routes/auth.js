


const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { signToken } = require("../auth/jwt");
const { requireAuth } = require("../auth/middleware");
const { loginLimiter, registerLimiter } = require("../middleware/rateLimits");
const { OAuth2Client } = require("google-auth-library");
const { findOrCreateGoogleUser } = require("../auth/googleAccount");

const googleClient = new OAuth2Client();

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = (u) => ({ id: u._id, email: u.email, name: u.name });

// compared against when the email does not exist, so "no such user" and
// "wrong password" take about the same time
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const { email, password, name } = req.body || {};
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    const errors = [];
    if (!EMAIL_RE.test(cleanEmail)) errors.push("a valid email is required");
    if (typeof password !== "string" || password.length < 8) {
      errors.push("password must be at least 8 characters");
    } else if (Buffer.byteLength(password) > 72) {
      errors.push("password must be at most 72 bytes");
    }
    if (errors.length) return res.status(400).json({ errors });

    if (await User.findOne({ email: cleanEmail })) {
      return res.status(409).json({ error: "email already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let user;
    try {
      user = await User.create({
        email: cleanEmail,
        name: typeof name === "string" ? name : undefined,
        passwordHash,
      });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: "email already registered" });
      }
      throw err;
    }

    res.status(201).json({ token: signToken(user._id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const user = cleanEmail ? await User.findOne({ email: cleanEmail }) : null;

    const hash = user && user.passwordHash ? user.passwordHash : DUMMY_HASH;
    const ok = typeof password === "string" && (await bcrypt.compare(password, hash));

    if (!user || !user.passwordHash || !ok) {
      return res.status(401).json({ error: "invalid email or password" });
    }
    res.json({ token: signToken(user._id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

// the browser sends the signed proof Google gave it ("credential")
router.post("/google", loginLimiter, async (req, res, next) => {
  try {
    const { credential } = req.body || {};
    if (typeof credential !== "string" || credential.length < 20 || credential.length > 5000) {
      return res.status(400).json({ error: "a Google credential is required" });
    }
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({ error: "Google sign in is not set up on the server" });
    }

    // checks the signature with Google's keys, that the token was made for OUR
    // app (audience), who issued it, and that it has not expired
    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({ error: "Google sign in failed. Please try again." });
    }

    const user = await findOrCreateGoogleUser(payload);
    res.json({ token: signToken(user._id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

// the browser sends the signed proof Google gave it ("credential")
router.post("/google", loginLimiter, async (req, res, next) => {
  try {
    const { credential } = req.body || {};
    if (typeof credential !== "string" || credential.length < 20 || credential.length > 5000) {
      return res.status(400).json({ error: "a Google credential is required" });
    }
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({ error: "Google sign in is not set up on the server" });
    }

    // checks the signature with Google's keys, that the token was made for OUR
    // app (audience), who issued it, and that it has not expired
    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({ error: "Google sign in failed. Please try again." });
    }

    const user = await findOrCreateGoogleUser(payload);
    res.json({ token: signToken(user._id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

module.exports = router;


