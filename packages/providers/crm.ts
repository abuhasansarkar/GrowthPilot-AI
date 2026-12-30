import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import type { Envelope } from "../contracts/crm";
export function target(
  workspace: string,
  secret: string,
  env: Record<string, string | undefined> = process.env,
) {
  if (
    env.APP_ENV !== "local" ||
    env.DEMO_ENABLED !== "true" ||
    env.LIVE_PUBLISH_ENABLED === "true"
  )
    throw Error("Local CRM disabled");
  const custom = env.CRM_LOCAL_WORKSPACE === workspace;
  const external = custom && env.CRM_TEST_SEND === "true";
  const url = new URL(
    custom
      ? env.CRM_LOCAL_URL!
      : new URL("/v1/crm-receiver", env.API_URL!).href,
  );
  const key = custom ? env.CRM_LOCAL_SIGNING_KEY : secret;
  if (
    (external
      ? url.protocol !== "https:" ||
        !!url.port ||
        !url.hostname.includes(".") ||
        /^[\d.]+$/.test(url.hostname) ||
        url.hostname.endsWith(".local")
      : url.protocol !== "http:" ||
        url.hostname !== "127.0.0.1" ||
        !url.port) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !key ||
    key.length < 32
  )
    throw Error("Check local CRM settings");
  return {
    url: url.href,
    key,
    name: external
      ? "External test CRM"
      : custom
        ? "Custom local CRM"
        : "Built-in test inbox",
    id: createHash("sha256").update(url.href).digest("hex"),
  };
}
export function sign(body: string | Buffer, at: string, key: string) {
  return createHmac("sha256", key)
    .update(at + ".")
    .update(body)
    .digest("hex");
}
export function authentic(
  body: Buffer,
  at: string,
  signature: string,
  key: string,
  now = Date.now(),
) {
  return (
    /^\d{10}$/.test(at) &&
    Math.abs(now - Number(at) * 1000) <= 300000 &&
    /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(sign(body, at, key), "hex"),
    )
  );
}
export type Result = "accepted" | "temporary" | "rejected";
export async function deliver(
  event: Envelope,
  destination: ReturnType<typeof target>,
  send = fetch,
): Promise<Result> {
  const body = JSON.stringify(event),
    at = String(Math.floor(Date.now() / 1000));
  try {
    const res = await send(destination.url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.eventId,
        "x-gp-time": at,
        "x-gp-signature": sign(body, at, destination.key),
      },
      body,
    });
    await res.body?.cancel().catch(() => {});
    return res.ok
      ? "accepted"
      : res.status === 408 || res.status === 429 || res.status >= 500
        ? "temporary"
        : "rejected";
  } catch {
    return "temporary";
  }
}
