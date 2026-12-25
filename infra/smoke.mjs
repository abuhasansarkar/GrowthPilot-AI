import "dotenv/config";
import assert from "node:assert/strict";
for (const [url, key, value] of [
  [process.env.API_URL + "/health", "status", "alive"],
  [process.env.APP_URL + "/api/ready", "status", "healthy"],
  [process.env.APP_URL + "/api/harbor", "name", "Harbor Wash"],
  [process.env.APP_URL + "/api/north", "name", "North Studio"],
]) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  assert.equal(res.status, 200);
  assert.equal((await res.json())[key], value);
  console.log("OK", url);
}
