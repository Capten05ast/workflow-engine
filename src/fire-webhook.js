


// usage: node src/fire-webhook.js "<webhook url>" name=Aditya source=test
const [url, ...pairs] = process.argv.slice(2);

if (!url) {
  console.log('usage: node src/fire-webhook.js "<webhook url>" [key=value ...]');
  process.exit(1);
}

const body = {};
for (const pair of pairs) {
  const i = pair.indexOf("=");
  if (i > 0) body[pair.slice(0, i)] = pair.slice(i + 1);
}

fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})
  .then(async (res) => console.log(res.status, await res.text()))
  .catch((err) => console.error("FAILED:", (err.cause && err.cause.code) || err.message));