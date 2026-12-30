import { createHash, createHmac, timingSafeEqual } from "node:crypto";
// Derived, so no signing key is stored. Raising the version replaces it.
export const signingKey = (
  master: string,
  workspace: string,
  version: number,
) =>
  "gpe_" +
  createHmac("sha256", master)
    .update("site-events:" + workspace + ":" + version)
    .digest("hex");
const mac = (key: string, at: number, body: string | Buffer) =>
  createHmac("sha256", key)
    .update(at + ".")
    .update(body)
    .digest();
export const sign = (key: string, body: string, now = Date.now()) => {
  const at = Math.floor(now / 1000);
  return "t=" + at + ",v1=" + mac(key, at, body).toString("hex");
};
export function verify(
  key: string,
  body: Buffer,
  header: unknown,
  now = Date.now(),
) {
  const found =
    typeof header === "string" &&
    header.match(/^t=(\d{10}),v1=([a-f0-9]{64})$/);
  if (!found) return false;
  const at = Number(found[1]);
  return (
    timingSafeEqual(mac(key, at, body), Buffer.from(found[2]!, "hex")) &&
    Math.abs(now / 1000 - at) <= 300
  );
}
// The secret part of an address for form tools that cannot sign an event.
export const formKey = (master: string, workspace: string, version: number) =>
  createHmac("sha256", master)
    .update("form-link:" + workspace + ":" + version)
    .digest("base64url");
// A tool that repeats the same message must not count a second lead. The
// digest cannot be turned back into what the visitor wrote.
export const formEvent = (master: string, workspace: string, raw: Buffer) =>
  "form-" +
  createHmac("sha256", master)
    .update("form-event:" + workspace + ":")
    .update(raw)
    .digest("hex")
    .slice(0, 48);
export const sameKey = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => createHash("sha256").update(v).digest());
  return timingSafeEqual(x!, y!);
};
