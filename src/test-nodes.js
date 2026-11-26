

const { getExecutor } = require("./nodes");

async function main() {
  const log = await getExecutor("log")({ message: "hello engine" }, {});
  console.log("log ->", log);

  const http = await getExecutor("http")({ url: "https://api.github.com" }, {});
  console.log("http ->", http.status, Object.keys(http.body).slice(0, 3));

  const yes = await getExecutor("condition")({ left: 10, operator: ">", right: 5 }, {});
  const no = await getExecutor("condition")({ left: "abc", operator: "contains", right: "z" }, {});
  console.log("condition ->", yes, no);

  try {
    await getExecutor("nope");
  } catch (e) {
    console.log("unknown type ->", e.message);
  }
}

main();
