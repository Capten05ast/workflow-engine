


const cronParser = require("cron-parser");

const MIN_INTERVAL_MS = 60 * 1000;

// works with both the old and the new cron-parser API
function parseCron(pattern, tz) {
  const opts = { tz };
  if (cronParser.CronExpressionParser) {
    return cronParser.CronExpressionParser.parse(pattern, opts);
  }
  return cronParser.parseExpression(pattern, opts);
}

// returns an error message, or null when the config is fine
function checkCronConfig(config) {
  const pattern = config && config.pattern;
  if (!pattern || typeof pattern !== "string") {
    return "cron trigger needs config.pattern";
  }

  const tz = (config && config.tz) || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return `unknown timezone "${tz}"`;
  }

  try {
    const it = parseCron(pattern, tz);
    const first = it.next().toDate().getTime();
    const second = it.next().toDate().getTime();
    if (second - first < MIN_INTERVAL_MS) {
      return "cron schedule must be at least 1 minute apart";
    }
  } catch (err) {
    return `invalid cron schedule: ${err.message}`;
  }

  return null;
}

module.exports = { checkCronConfig };


