


const nodemailer = require("nodemailer");
const User = require("../models/User");
const { NodeError } = require("./errors");
const { reserveUsage, releaseUsage } = require("./usage");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 5;
const MAX_SUBJECT = 200;
const MAX_BODY = 20000;

let transporter = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: (process.env.EMAIL_APP_PASSWORD || "").replace(/\s+/g, ""),
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporter;
}

// retry only when the message clearly was not accepted,
// so a retry cannot send the same email twice
function isRetryable(err) {
  if (err.responseCode >= 400 && err.responseCode < 500) return true;
  return ["ECONNECTION", "ETIMEDOUT", "EDNS"].includes(err.code);
}

// config: { to, subject, text }
module.exports = async function emailNode(config, context) {
  if (!context.userId) throw new NodeError("email node needs a workflow owner");
  if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASSWORD) {
    throw new NodeError("email is not configured on the server");
  }

  const recipients = (Array.isArray(config.to) ? config.to : String(config.to ?? "").split(","))
    .map((r) => String(r).trim().toLowerCase())
    .filter(Boolean);
  if (recipients.length === 0) throw new NodeError("email node needs a recipient (to)");
  if (recipients.length > MAX_RECIPIENTS) {
    throw new NodeError(`email node allows at most ${MAX_RECIPIENTS} recipients`);
  }
  const bad = recipients.find((r) => !EMAIL_RE.test(r));
  if (bad) throw new NodeError(`"${bad}" is not a valid email address`);

  const subject = String(config.subject ?? "").trim();
  const text = String(config.text ?? "");
  if (!subject) throw new NodeError("email node needs a subject");
  if (/[\r\n]/.test(subject)) throw new NodeError("email subject cannot contain line breaks");
  if (subject.length > MAX_SUBJECT) throw new NodeError(`email subject is longer than ${MAX_SUBJECT} characters`);
  if (!text.trim()) throw new NodeError("email node needs a text body");
  if (text.length > MAX_BODY) throw new NodeError(`email text is longer than ${MAX_BODY} characters`);

  // by default a user can only email their own account address
  if (process.env.EMAIL_ALLOW_ANY_RECIPIENT !== "true") {
    const owner = await User.findById(context.userId).select("email");
    if (!owner) throw new NodeError("workflow owner not found");
    if (recipients.some((r) => r !== owner.email)) {
      throw new NodeError("you can only send emails to your own account address");
    }
  }

  const limit = Number(process.env.EMAIL_DAILY_LIMIT) || 20;
  const day = await reserveUsage(context.userId, "email", limit);
  if (!day) throw new NodeError(`daily email limit reached (${limit} per day)`);

  const fromName = process.env.EMAIL_FROM_NAME || "Workflow Engine";
  try {
    const info = await getTransporter().sendMail({
      from: `"${fromName}" <${process.env.EMAIL_USER}>`,
      to: recipients.join(", "),
      subject,
      text,
    });
    return { accepted: info.accepted, messageId: info.messageId };
  } catch (err) {
    await releaseUsage(context.userId, "email", day);
    if (err.code === "EAUTH") {
      throw new NodeError(
        `Gmail rejected the login (check EMAIL_USER and EMAIL_APP_PASSWORD): ${String(err.response || "").slice(0, 200)}`
      );
    }
  }
};

