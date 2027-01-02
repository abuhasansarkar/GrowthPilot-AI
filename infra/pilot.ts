import "dotenv/config";
import { randomUUID } from "node:crypto";
import { sendMail } from "../packages/providers/mail";
import { notifyChanges } from "../packages/providers/release";
function localOrigin(input: string | undefined) {
  const url = new URL(input ?? "");
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    !url.port ||
    url.origin !== input
  )
    throw Error("Not a local origin");
  return url.origin;
}
async function main() {
  const env = process.env;
  if (
    env.APP_ENV !== "local" ||
    env.DEMO_ENABLED !== "true" ||
    [
      "LIVE_PUBLISH_ENABLED",
      "META_TEST_SEND",
      "CRM_TEST_SEND",
      "INBOX_TEST_ENABLED",
      "WP_STAGING_WRITES",
      "WP_STAGING_PUBLISH",
      "PLANNER_LIVE",
      "MARKETING_AI_LIVE",
      "CUSTOMER_MAIL_LIVE",
      "FOLLOWUP_LIVE",
      "CRM_LIVE",
    ].some((k) => env[k] === "true")
  )
    throw Error("Local demo only");
  const app = localOrigin(env.APP_URL),
    api = localOrigin(env.API_URL);
  const get = (url: string) =>
    fetch(url, { redirect: "manual", signal: AbortSignal.timeout(7000) });
  for (const path of [
    "/account",
    "/pricing",
    "/support",
    "/terms",
    "/privacy",
    "/deletion",
    "/disconnect",
  ]) {
    const page = await get(app + path);
    if (
      page.status !== 200 ||
      !(await page.text()).includes(
        path === "/account" ? "<title>Sign in" : "<h1",
      )
    )
      throw Error("Page failed " + path);
    console.log("Page OK", path);
  }
  const ready = await get(app + "/api/ready");
  if (ready.status !== 200 || (await ready.json()).status !== "healthy")
    throw Error("Not ready");
  const privatePage = await get(app + "/workspace");
  if (
    ![303, 307, 308].includes(privatePage.status) ||
    new URL(privatePage.headers.get("location") ?? "", app).pathname !==
      "/account"
  )
    throw Error("Workspace guard");
  const inbox = await get(api + "/v1/workspaces/" + randomUUID() + "/inbox");
  if (![401, 403].includes(inbox.status)) throw Error("Inbox guard");
  console.log("Ready and anonymous access denied");
  const address = randomUUID() + "@example.test",
    seen = new Map<string, number>();
  const test = (subject: string, body: string) =>
    sendMail(address, subject, "Local rehearsal only.\n" + body);
  await notifyChanges(seen, ["worker_missing"], Date.now(), test);
  await notifyChanges(seen, ["worker_missing"], Date.now(), test);
  await notifyChanges(seen, [], Date.now(), test);
  const res = await get("http://127.0.0.1:58025/api/v1/messages?limit=50");
  const data = (await res.json()) as {
    messages: { Subject: string; To: { Address: string }[] }[];
  };
  const found = data.messages.filter((m) =>
    m.To.some((t) => t.Address === address),
  );
  if (
    found.length !== 2 ||
    !found.some((m) => m.Subject.includes("recovered")) ||
    !found.some((m) => m.Subject.includes("open problem"))
  )
    throw Error("Mailpit receipt");
  console.log(
    "Mailpit OK. One simulated incident, one recovery, no repeat. No external delivery.",
  );
}
main().catch((e) => {
  console.error(
    "Local pilot failed",
    e instanceof Error &&
      /^(Page failed|Workspace guard|Inbox guard|Mailpit receipt|Local demo only|Not ready|Not a local origin)/.test(
        e.message,
      )
      ? e.message
      : "Check local services",
  );
  process.exitCode = 1;
});
