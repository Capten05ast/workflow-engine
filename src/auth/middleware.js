


const mongoose = require("mongoose");
const User = require("../models/User");
const { verifyToken } = require("./jwt");

// protects a route: reads "Authorization: Bearer <token>", loads the user
async function requireAuth(req, res, next) {
  try {
    const header = req.get("authorization") || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ error: "login required" });
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return res.status(401).json({ error: "invalid or expired token" });
    }

    if (!mongoose.isValidObjectId(payload.sub)) {
      return res.status(401).json({ error: "invalid or expired token" });
    }
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: "invalid or expired token" });

    req.user = user;
    req.userId = user._id;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireAuth };


