


const Usage = require("../models/Usage");

const today = () => new Date().toISOString().slice(0, 10);

// takes one unit from the user's daily allowance.
// Returns the day string when it worked, or null when the limit is used up.
async function reserveUsage(userId, kind, limit) {
  if (!(limit > 0)) return null;

  // wait until the unique index exists, so duplicate counters cannot appear
  await Usage.init();

  const day = today();
  const key = { userId, day, kind };

  // step 1: make sure today's counter exists (safe to repeat, count is untouched)
  try {
    await Usage.updateOne(key, { $setOnInsert: { count: 0 } }, { upsert: true });
  } catch (err) {
    // two runs created it at the same moment: fine, it exists now
    if (err.code !== 11000) throw err;
  }

  // step 2: add one, but only while the counter is below the limit.
  // This is a single atomic operation in MongoDB, so parallel runs cannot
  // go over the limit.
  const result = await Usage.updateOne(
    { ...key, count: { $lt: limit } },
    { $inc: { count: 1 } }
  );

  return result.modifiedCount === 1 ? day : null;
}

// gives the unit back (used when the email or AI call failed)
async function releaseUsage(userId, kind, day) {
  await Usage.updateOne(
    { userId, day, kind, count: { $gt: 0 } },
    { $inc: { count: -1 } }
  );
}

module.exports = { reserveUsage, releaseUsage };