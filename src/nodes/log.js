

module.exports = async function logNode(config, context) {
  console.log("[LOG]", config.message);
  return { message: config.message };
};
