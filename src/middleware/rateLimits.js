


const rateLimit = require("express-rate-limit");

function makeLimiter({ windowMs, limit, message, ...rest }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: message }),
    ...rest,
  });
}

const num = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);

// wrong passwords: only failed attempts count, 10 per 15 minutes per IP
const loginLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: num(process.env.RATE_LIMIT_LOGIN, 10),
  skipSuccessfulRequests: true,
  message: "too many failed login attempts, try again later",
});

// new accounts: 30 per hour per IP
const registerLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: num(process.env.RATE_LIMIT_REGISTER, 30),
  message: "too many sign ups from this address, try again later",
});

// webhooks: 120 per minute per IP (before we even look the token up)...
const webhookIpLimiter = makeLimiter({
  windowMs: 60 * 1000,
  limit: num(process.env.RATE_LIMIT_WEBHOOK_IP, 120),
  message: "too many requests, slow down",
});

// ...and 60 per minute per webhook token
const webhookLimiter = makeLimiter({
  windowMs: 60 * 1000,
  limit: num(process.env.RATE_LIMIT_WEBHOOK, 60),
  keyGenerator: (req) => req.params.token,
  message: "too many requests to this webhook, slow down",
});

module.exports = { makeLimiter, loginLimiter, registerLimiter, webhookIpLimiter, webhookLimiter };
