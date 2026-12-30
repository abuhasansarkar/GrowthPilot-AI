import { seal, unseal } from "./facebook";
// One key protects every stored token unless a provider has its own.
// A comma separates the current key from older ones during a rotation.
export function tokenKeys(
  name: "META_TOKEN_KEY" | "GSC_TOKEN_KEY" | "TOKEN_KEY",
  env: Record<string, string | undefined> = process.env,
) {
  const keys = (env[name] || env.TOKEN_KEY || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => Buffer.from(k, "base64"));
  return keys.every((k) => k.length === 32) ? keys : [];
}
export function lock(value: unknown, context: string, keys: Buffer[]) {
  if (!keys[0]) throw Error("Token key missing");
  return seal(value, context, keys[0]);
}
export function unlock<T>(value: string, context: string, keys: Buffer[]): T {
  for (const key of keys)
    try {
      return unseal<T>(value, context, key);
    } catch {
      /* Try the older key. */
    }
  throw Error("Stored credential cannot be read");
}
