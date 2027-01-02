import {
  createHmac,
  timingSafeEqual,
  createHash,
  randomBytes,
} from "node:crypto";
import type { Envelope } from "../contracts/crm";
import { lock, tokenKeys, unlock } from "./keys";
import { postPublic } from "./webhook";
import { validateUrl } from "./website";
export type Destination = {
  url: string;
  key: string;
  name: string;
  id: string;
  // A receiver of a customer on the internet.
  live: boolean;
};
const fingerprint = (url: string) =>
  createHash("sha256").update(url).digest("hex");
const keyContext = (workspace: string) => "crm:" + workspace;
export const newKey = (workspace: string) =>
  lock(
    randomBytes(32).toString("hex"),
    keyContext(workspace),
    tokenKeys("TOKEN_KEY"),
  );
export const readKey = (workspace: string, sealed: string) =>
  unlock<string>(sealed, keyContext(workspace), tokenKeys("TOKEN_KEY"));
export function receiverAddress(raw: string) {
  const { href: url, hostname: name } = validateUrl(raw);
  return { url, name, id: fingerprint(url) };
}
// Throws when nothing is connected yet.
export function receiver(link: {
  workspace_id: string;
  url: string | null;
  signing_key: string | null;
}): Destination {
  if (!link.url || !link.signing_key) throw Error("No receiver connected");
  return {
    ...receiverAddress(link.url),
    key: readKey(link.workspace_id, link.signing_key),
    live: true,
  };
}
export function target(
  workspace: string,
  secret: string,
  env: Record<string, string | undefined> = process.env,
): Destination {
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
    id: fingerprint(url.href),
    live: false,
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
const verdict = (status: number): Result =>
  status >= 200 && status < 300
    ? "accepted"
    : status === 408 || status === 429 || status >= 500
      ? "temporary"
      : "rejected";
export async function deliver(
  event: Envelope,
  destination: Destination,
  send = fetch,
  post = postPublic,
): Promise<Result> {
  const body = JSON.stringify(event),
    at = String(Math.floor(Date.now() / 1000));
  const headers = {
    "content-type": "application/json",
    "idempotency-key": event.eventId,
    "x-gp-time": at,
    "x-gp-signature": sign(body, at, destination.key),
  };
  try {
    if (destination.live)
      return verdict(await post(destination.url, headers, body));
    const res = await send(destination.url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers,
      body,
    });
    await res.body?.cancel().catch(() => {});
    return verdict(res.status);
  } catch {
    // A receiver sees the same event ID again and can ignore it.
    return "temporary";
  }
}
