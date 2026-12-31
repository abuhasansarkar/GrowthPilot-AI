import { createHash, createHmac } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
// Private picture storage in Cloudflare R2 through its S3 interface. Checked
// against its documentation on 2026-12-31. See docs/providers.md.
type Env = Record<string, string | undefined>;
const reasons = {
  unavailable: [
    503,
    "The picture storage did not answer. Try again in a moment.",
  ],
  setup: [
    503,
    "The picture storage refused this server. Tell the person who runs it.",
  ],
  missing: [409, "This picture is no longer in the storage. Upload it again."],
  changed: [
    409,
    "The stored picture differs from the uploaded one. Upload it again.",
  ],
} as const;
export class StorageError extends Error {
  status: number;
  constructor(
    public code: keyof typeof reasons,
    // For the person who runs the server. It never contains a login.
    public detail = "",
  ) {
    super(reasons[code][1]);
    this.name = "StorageError";
    this.status = reasons[code][0];
  }
}
export const picturesInBucket = (env: Env = process.env) =>
  env.MEDIA_STORE?.trim() === "r2";
export const validBucket = (name: string) =>
  /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name);
// Only the storage of Cloudflare. A local copy may also use a test server.
export function endpoint(env: Env = process.env) {
  const bucket = env.S3_BUCKET?.trim() ?? "";
  let root = env.S3_ENDPOINT?.trim().replace(/\/+$/, "") ?? "";
  // Cloudflare also shows this address with the bucket at its end.
  if (bucket && root.endsWith("/" + bucket))
    root = root.slice(0, -bucket.length - 1);
  const known =
    /^https:\/\/[0-9a-f]{32}(\.(eu|us|fedramp))?\.r2\.cloudflarestorage\.com$/;
  const local =
    env.APP_ENV === "local" && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(root);
  return known.test(root) || local ? root : null;
}
export function storage(env: Env = process.env) {
  const root = endpoint(env),
    bucket = env.S3_BUCKET?.trim() ?? "",
    id = env.S3_ACCESS_KEY_ID?.trim(),
    secret = env.S3_SECRET_ACCESS_KEY?.trim();
  return root && validBucket(bucket) && id && secret
    ? { address: root + "/" + bucket, id, secret }
    : null;
}
export const digestOf = (data: Uint8Array | string) =>
  createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, text: string) =>
  createHmac("sha256", key).update(text).digest();
// AWS Signature Version 4. R2 uses it with the region auto.
export function sign(
  method: string,
  url: URL,
  digest: string,
  login: { id: string; secret: string },
  at = new Date(),
  region = "auto",
) {
  const time = at.toISOString().replace(/[-:]|\.\d+/g, "");
  const scope = [time.slice(0, 8), region, "s3", "aws4_request"];
  const names = "host;x-amz-content-sha256;x-amz-date";
  const request = [
    method,
    url.pathname,
    url.search.slice(1),
    "host:" + url.host,
    "x-amz-content-sha256:" + digest,
    "x-amz-date:" + time,
    "",
    names,
    digest,
  ].join("\n");
  const key = scope.reduce<string | Buffer>(hmac, "AWS4" + login.secret);
  const signature = hmac(
    key,
    ["AWS4-HMAC-SHA256", time, scope.join("/"), digestOf(request)].join("\n"),
  ).toString("hex");
  return {
    "x-amz-content-sha256": digest,
    "x-amz-date": time,
    Authorization: `AWS4-HMAC-SHA256 Credential=${login.id}/${scope.join("/")}, SignedHeaders=${names}, Signature=${signature}`,
  };
}
// A prepared picture is at most 1,800 pixels wide and high.
const limit = 20000000;
async function read(response: Response) {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.length;
    if (size > limit) throw new StorageError("changed");
    parts.push(part);
  }
  return Buffer.concat(parts);
}
async function call(
  method: "GET" | "PUT" | "DELETE",
  path: string,
  body?: Uint8Array<ArrayBuffer>,
) {
  const store = storage();
  if (!store)
    throw new StorageError("setup", "The S3 settings are incomplete.");
  const url = new URL(store.address + path);
  const digest = digestOf(body ?? "");
  // A large picture may need a while from a slow line. The website waits 30 seconds.
  const upload = body && AbortSignal.timeout(25000);
  // Every request can be repeated safely, because a name is used only once.
  for (let attempt = 1; ; attempt++) {
    let detail = "";
    try {
      const response = await fetch(url, {
        method,
        body,
        headers: {
          ...sign(method, url, digest, store),
          ...(body ? { "Content-Type": "image/png" } : {}),
        },
        redirect: "error",
        signal: upload ?? AbortSignal.timeout(12000),
      });
      if (response.ok) return await read(response);
      const reason = /<Code>(\w{1,60})</.exec(
        String(await read(response)),
      )?.[1];
      detail = `Cloudflare answered HTTP ${response.status}${reason ? " " + reason : ""}.`;
      if (response.status === 404 && reason !== "NoSuchBucket")
        throw new StorageError("missing", detail);
      if (response.status < 500 && response.status !== 429)
        throw new StorageError("setup", detail);
    } catch (e) {
      if (e instanceof StorageError) throw e;
      const { code } = (e as { cause?: { code?: string } }).cause ?? {};
      // An unknown account has no certificate. Observed on 2026-12-31.
      detail ||= code?.endsWith("HANDSHAKE_FAILURE")
        ? "Cloudflare does not know this account. Check S3_ENDPOINT."
        : `Cloudflare did not answer${code ? " (" + code + ")" : ""}.`;
    }
    if (attempt === 2) throw new StorageError("unavailable", detail);
    await wait(300);
  }
}
export async function putObject(key: string, data: Uint8Array) {
  await call("PUT", "/" + key, new Uint8Array(data));
  return digestOf(data);
}
export async function getObject(key: string, digest: string) {
  const data = await call("GET", "/" + key);
  // An approved picture must be the one that people have seen.
  if (digestOf(data) !== digest) throw new StorageError("changed");
  return data;
}
export async function deleteObject(key: string) {
  await call("DELETE", "/" + key);
}
export async function listObjects(prefix: string) {
  const names: string[] = [];
  let next: string | undefined;
  do {
    const query = Object.entries({
      ...(next ? { "continuation-token": next } : {}),
      "list-type": "2",
      prefix,
    })
      .map((pair) => pair.map(encodeURIComponent).join("="))
      .join("&");
    const page = (await call("GET", "/?" + query)).toString();
    names.push(...[...page.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]!));
    next = /<NextContinuationToken>([^<]+)</.exec(page)?.[1];
  } while (next);
  return names;
}
