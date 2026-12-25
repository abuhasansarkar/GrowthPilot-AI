import { setTimeout as wait } from "node:timers/promises";
import { spawn } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const { DATABASE_URL, REDIS_URL, APP_ENV, DEMO_ENABLED } = parse(
  readFileSync(".env"),
);
assert.equal(APP_ENV, "local");
assert.equal(DEMO_ENABLED, "true");
for (const url of [DATABASE_URL, REDIS_URL])
  assert.equal(new URL(url).hostname, "127.0.0.1");
const API_URL = "http://127.0.0.1:4100";
const child = spawn(process.execPath, ["dist/apps/api/main.js"], {
  stdio: "ignore",
  env: {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    APP_ENV,
    DEMO_ENABLED,
    API_URL,
    APP_URL: "http://127.0.0.1:3000",
    SESSION_SECRET: randomBytes(32).toString("hex"),
    DATABASE_URL,
    REDIS_URL,
    OUTBOUND_PAUSED: "true",
  },
});
try {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw Error("Isolated API failed");
    if (
      await fetch(API_URL + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(250);
  }
  const seconds = process.argv.includes("--quick") ? 10 : 600;
  const samples = [];
  let errors = 0;
  const end = performance.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const slug = i % 2 ? "harbor" : "north";
      while (performance.now() < end) {
        const start = performance.now();
        try {
          if (child.exitCode !== null) throw Error();
          const res = await fetch(API_URL + "/v1/demo/" + slug, {
            signal: AbortSignal.timeout(3000),
          });
          if (!res.ok || !(await res.json()).name) throw Error();
        } catch {
          errors++;
        }
        samples.push(performance.now() - start);
        await wait(1000);
      }
    }),
  );
  samples.sort((a, b) => a - b);
  const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
  console.log(
    JSON.stringify({
      seconds,
      clients: 20,
      reads: samples.length,
      errors,
      p95Ms: p95,
    }),
  );
  assert.ok(p95 < 500 && errors / samples.length < 0.01);
} finally {
  child.kill();
}
