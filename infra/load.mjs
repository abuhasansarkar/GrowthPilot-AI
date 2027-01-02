import { setTimeout as wait } from "node:timers/promises";
import { spawn } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const { DATABASE_URL, REDIS_URL, APP_ENV, DEMO_ENABLED } = parse(
  readFileSync(".env"),
);
assert.equal(APP_ENV, "local");
assert.equal(DEMO_ENABLED, "true");
for (const url of [DATABASE_URL, REDIS_URL])
  assert.equal(new URL(url).hostname, "127.0.0.1");
const API_URL = "http://127.0.0.1:4100";
const APP_URL = "http://127.0.0.1:3000";
// The same number of connections as in compose.production.yaml.
const database = new URL(DATABASE_URL);
database.searchParams.set("connection_limit", "20");
const quick = process.argv.includes("--quick");
const child = spawn(process.execPath, ["dist/apps/api/main.js"], {
  stdio: "ignore",
  env: {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    APP_ENV,
    DEMO_ENABLED,
    API_URL,
    APP_URL,
    SESSION_SECRET: randomBytes(32).toString("hex"),
    DATABASE_URL: database.href,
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
  const seconds = quick ? 10 : 600;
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
  await signedIn();
} finally {
  child.kill();
}
// One team opens the pages of one business at the same moment. Each page sends
// several requests, and none of them may end in a server error.
async function signedIn() {
  const email = randomUUID() + "@example.test",
    password = randomUUID();
  const send = (path, body, cookie = "") =>
    fetch(API_URL + path, {
      method: "POST",
      headers: { origin: APP_URL, "content-type": "application/json", cookie },
      body: JSON.stringify(body),
    });
  const made = await send("/api/auth/sign-up/email", {
    name: "Load",
    email,
    password,
  });
  assert.ok(made.ok, "Sign-up answered " + made.status);
  const link = new URL(await verification(email));
  await fetch(API_URL + link.pathname + link.search, { redirect: "manual" });
  const entered = await send("/api/auth/sign-in/email", { email, password });
  assert.ok(entered.ok, "Sign-in answered " + entered.status);
  const cookie = entered.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const workspace = await send(
    "/v1/workspaces",
    {
      name: "Load check",
      city: "Tampa",
      service: "",
      cta: "",
      timezone: "UTC",
      locale: "en-US",
    },
    cookie,
  );
  assert.equal(workspace.status, 201);
  const base = API_URL + "/v1/workspaces/" + (await workspace.json()).id;
  const pages = [
    "overview",
    "notices",
    "leads",
    "reviews",
    "tasks/open",
    "billing",
    "brand",
    "campaigns",
  ];
  const people = quick ? 10 : 40,
    seconds = quick ? 8 : 60,
    end = performance.now() + seconds * 1000,
    times = [],
    answers = {};
  await Promise.all(
    Array.from({ length: people }, async () => {
      while (performance.now() < end) {
        await Promise.all(
          pages.map(async (page) => {
            const start = performance.now();
            const status = await fetch(base + "/" + page, {
              headers: { cookie },
              signal: AbortSignal.timeout(15000),
            })
              .then(async (r) => (await r.arrayBuffer(), r.status))
              .catch(() => 0);
            answers[status] = (answers[status] ?? 0) + 1;
            times.push(performance.now() - start);
          }),
        );
        await wait(1000);
      }
    }),
  );
  times.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      signedIn: people,
      seconds,
      answers,
      p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    }),
  );
  assert.deepEqual(Object.keys(answers), ["200"]);
}
async function verification(email) {
  const inbox = "http://127.0.0.1:58025/api/v1/";
  const read = async (path) => (await fetch(inbox + path)).json();
  for (let i = 0; i < 40; i++) {
    const { messages } = await read("messages?limit=50");
    const found = messages.find((m) => m.To[0]?.Address === email);
    const url =
      found &&
      (await read("message/" + found.ID)).Text.match(
        /http:\/\/127\.0\.0\.1:\d+\/\S+/,
      )?.[0];
    if (url) return url;
    await wait(250);
  }
  throw Error("No verification email arrived");
}
