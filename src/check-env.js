


require("dotenv").config();

const user = process.env.EMAIL_USER || "";
const pass = process.env.EMAIL_APP_PASSWORD || "";

console.log("EMAIL_USER:", user ? user.replace(/^(.{2}).*(@.*)$/, "$1***$2") : "(missing)");
console.log("password length:", pass.length, "(a Google app password is 16 letters)");
console.log("has spaces:", /\s/.test(pass));
console.log("has quotes:", /["']/.test(pass));
console.log("only letters a-z:", /^[a-z]+$/i.test(pass));
console.log("AI key set:", Boolean(process.env.GEMINI_API_KEY), "| model:", process.env.AI_MODEL || "(missing)");








