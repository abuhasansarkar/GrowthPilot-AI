import type { PostState } from "../../contracts/channels";
import type { Item } from "../../contracts/studio";
import { FacebookError as ChannelError, retrySeconds } from "../facebook";
// The delivery worker already knows the wording of these errors.
export { ChannelError };
export type Account = { id: string; name: string; token?: string };
export type Grant = {
  access: string;
  refresh?: string;
  // When the owner has to sign in again. Null while it renews by itself.
  expires: number | null;
  // When the worker should ask for a new token.
  renew: number | null;
  accounts: Account[];
};
export type Picture = { jpeg: Buffer; alt: string; url: string | null };
export type Posting = {
  grant: Grant;
  account: Account;
  item: Item;
  picture?: Picture;
};
export type Posted = {
  id: string;
  permalink: string | null;
  state: PostState;
};
export type Channel = {
  keys: [string, string];
  authorize(state: string, redirect: string): string;
  exchange(code: string, redirect: string): Promise<Grant>;
  renew?(grant: Grant): Promise<Grant>;
  // Confirms that the account still answers to this grant.
  check(grant: Grant, account: Account): Promise<void>;
  post(p: Posting): Promise<Posted>;
  look(grant: Grant, account: Account, id: string): Promise<Posted | null>;
  revoke?(grant: Grant): Promise<void>;
};
export const day = 86400000;
export const env = (name: string) => process.env[name] ?? "";
type Call = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  token?: string;
  json?: unknown;
  form?: Record<string, string>;
  bytes?: Buffer;
  allow?: number[];
};
export type Reply = { status: number; data: unknown; headers: Headers };
// Every address is fixed in this code, except LinkedIn's own upload address.
export async function call(
  name: string,
  url: string,
  c: Call = {},
): Promise<Reply> {
  const body = c.json
    ? JSON.stringify(c.json)
    : c.form
      ? new URLSearchParams(c.form)
      : c.bytes && new Uint8Array(c.bytes);
  const response = await fetch(url, {
    method: c.method ?? (body ? "POST" : "GET"),
    headers: {
      Accept: "application/json",
      ...(c.json ? { "Content-Type": "application/json" } : {}),
      ...(c.token ? { Authorization: "Bearer " + c.token } : {}),
      ...c.headers,
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  const { status, headers } = response;
  const text = await response.text();
  if (!response.ok && !c.allow?.includes(status))
    throw refusal(name, status, headers.get("retry-after"));
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* Some answers have no JSON body. The caller checks what it needs. */
  }
  return { status, data, headers };
}
export function refusal(
  name: string,
  status: number,
  retryAfter: string | null = null,
) {
  const at = " (" + name + ", HTTP " + status + ")";
  if (status === 429) {
    const seconds = retrySeconds(retryAfter);
    return new ChannelError(
      "Rate limited" + at,
      seconds <= day / 1000,
      seconds,
    );
  }
  if (status === 401) return new ChannelError("Expired or revoked token" + at);
  if (status === 403) return new ChannelError("Denied scope" + at);
  if (status >= 500) return new ChannelError("Unknown outcome" + at);
  return new ChannelError("Provider rejected request" + at);
}
// Nothing is public yet, so a lost connection or a server error can be tried again.
export async function ahead<T>(name: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ChannelError && !e.message.startsWith("Unknown")) throw e;
    throw new ChannelError(name + " was not available before sending", true);
  }
}
// The public address is useful but not required for the receipt.
export async function link(run: () => Promise<string>, host: RegExp) {
  try {
    const url = new URL(await run());
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      host.test(url.hostname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function needsUrl(p: Picture) {
  if (!p.url)
    throw new ChannelError(
      "Rejected image. This network loads images from a public HTTPS address of this server.",
    );
  return p.url;
}
