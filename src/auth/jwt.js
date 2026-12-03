


const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  throw new Error("JWT_SECRET is missing or too short in .env (use at least 32 characters)");
}

const signToken = (userId) =>
  jwt.sign({ sub: String(userId) }, SECRET, { algorithm: "HS256", expiresIn: "7d" });

// throws if the token is fake, tampered with or expired
const verifyToken = (token) => jwt.verify(token, SECRET, { algorithms: ["HS256"] });

module.exports = { signToken, verifyToken };


