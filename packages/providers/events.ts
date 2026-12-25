import { createHmac, timingSafeEqual } from "node:crypto";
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
