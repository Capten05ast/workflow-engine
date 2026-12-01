


// an error that says whether retrying could help
class NodeError extends Error {
  constructor(message, { retryable = false } = {}) {
    super(message);
    this.name = "NodeError";
    this.retryable = retryable;
  }
}

module.exports = { NodeError };

