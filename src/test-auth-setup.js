


// require this first in any test script that calls the API:
// it registers a throwaway user and adds the login token to requests
const realFetch = global.fetch;
let tokenPromise = null;

function getToken() {
  if (!tokenPromise) {
    tokenPromise = (async () => {
      const email = `test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
      const res = await realFetch("http://localhost:5000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "test-password-123" }),
      });
      const data = await res.json();
      if (!data.token) throw new Error("test user could not register: " + JSON.stringify(data));
      return data.token;
    })();
  }
  return tokenPromise;
}

global.fetch = async (url, options = {}) => {
  const u = String(url);
  const needsLogin =
    u.startsWith("http://localhost:5000/api") &&
    !u.includes("/api/auth/") &&
    !u.includes("/api/webhooks/");

  if (needsLogin) {
    const token = await getToken();
    options = {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    };
  }
  return realFetch(url, options);
};



