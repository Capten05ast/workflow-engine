


const executors = {
  http: require("./http"),
  log: require("./log"),
  condition: require("./condition"),
  email: require("./email"),
  ai: require("./ai"),
};

function getExecutor(type) {
  const fn = executors[type];
  if (!fn) throw new Error(`Unknown node type: ${type}`);
  return fn;
}

module.exports = { getExecutor };


