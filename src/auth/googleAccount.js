


const User = require("../models/User");

class AuthError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// payload = what Google says about the person, already verified by the caller
async function findOrCreateGoogleUser(payload) {
  if (!payload || !payload.sub || !payload.email) {
    throw new AuthError("Google did not return an email address", 401);
  }
  if (payload.email_verified !== true) {
    throw new AuthError("Your Google email address is not verified", 401);
  }

  const email = String(payload.email).trim().toLowerCase();

  // the same Google account always maps to the same user (sub never changes,
  // even if the person changes their email at Google)
  const existing = await User.findOne({ googleId: payload.sub });
  if (existing) return existing;

  // an email that already has a password account is never merged automatically:
  // emails are not verified at sign up here, so a merge could hand an account
  // to whoever registered that email first
  if (await User.findOne({ email })) {
    throw new AuthError(
      "An account with this email already exists. Log in with your password instead.",
      409
    );
  }

  try {
    return await User.create({
      email,
      name: payload.name || undefined,
      googleId: payload.sub,
    });
  } catch (err) {
    // two sign ins at the same moment: the other one created it first
    if (err.code === 11000) {
      const again = await User.findOne({ googleId: payload.sub });
      if (again) return again;
    }
    throw err;
  }
}

module.exports = { AuthError, findOrCreateGoogleUser };




