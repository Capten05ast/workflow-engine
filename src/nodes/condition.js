


module.exports = async function conditionNode(config, context) {
  const { left, operator, right } = config;
  let result;

  switch (operator) {
    case "==": result = left == right; break;
    case "!=": result = left != right; break;
    case ">":  result = Number(left) > Number(right); break;
    case "<":  result = Number(left) < Number(right); break;
    case "contains": result = String(left).includes(String(right)); break;
    default: throw new Error(`Unknown operator: ${operator}`);
  }

  return { result };
};





