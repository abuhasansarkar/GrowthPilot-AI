import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import sharp from "sharp";
import type { PageIdentity, Receipt } from "../contracts/social";
import { body, type Item } from "../contracts/studio";
export const scopes = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "pages_manage_engagement",
  "pages_read_user_engagement",
];
export const version = "v27.0";
export type Account = PageIdentity & {
  userToken: string;
  pageToken: string;
  expires: number;
  grants: string[];
};
export class FacebookError extends Error {
  constructor(
    message: string,
    // True only when the provider certainly did not accept the post.
    public retry = false,
    public after = 0,
  ) {
    super(message);
  }
}
export function classify(status: number, code: number, photo = false) {
  if (status === 429 || [4, 17, 32, 613, 80001].includes(code))
    return "Rate limited";
  if (code === 190 || status === 401) return "Expired or revoked token";
  if ([10, 200].includes(code) || status === 403) return "Denied scope";
  if (photo && [100, 324, 368].includes(code)) return "Rejected image";
  return status >= 500 ? "Unknown outcome" : "Provider rejected request";
}
export function seal(value: unknown, context: string, key: Buffer) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
export function unseal<T>(value: string, context: string, key: Buffer): T {
  const raw = Buffer.from(value, "base64"),
    cipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(raw.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(raw.subarray(12, -16)),
      cipher.final(),
    ]).toString(),
  );
}
async function graph(
  path: string,
  token: string,
  form?: FormData | URLSearchParams,
  remove = false,
): Promise<unknown> {
  const response = await fetch(
    "https://graph.facebook.com/" + version + "/" + path,
    {
      method: remove ? "DELETE" : form ? "POST" : "GET",
      headers: token ? { Authorization: "Bearer " + token } : {},
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    },
  );
  const data = await response.json();
  if (!response.ok || data?.error) {
    const code = Number(data?.error?.code) || 0;
    const kind = classify(response.status, code, path.endsWith("/photos"));
    throw new FacebookError(
      kind + " (Meta " + code + ", HTTP " + response.status + ")",
      kind === "Rate limited",
      Math.min(Number(response.headers.get("retry-after")) || 0, 86400),
    );
  }
  return data;
}
const page = z.object({
  id: z.string().regex(/^\d+$/),
  name: z.string(),
  access_token: z.string(),
  tasks: z.array(z.string()),
});
export function checkGrants(grants: string[], tasks: string[]) {
  const missing = scopes.filter((s) => !grants.includes(s));
  if (missing.length)
    throw new FacebookError("Denied scope: " + missing.join(", "));
  if (!["CREATE_CONTENT", "MANAGE", "MODERATE"].every((t) => tasks.includes(t)))
    throw new FacebookError("Page task missing");
}
async function pages(userToken: string, expires: number) {
  const permissions = z
    .object({
      data: z.array(z.object({ permission: z.string(), status: z.string() })),
    })
    .parse(await graph("me/permissions", userToken));
  const grants = permissions.data
    .filter((p) => p.status === "granted")
    .map((p) => p.permission);
  const result = z
    .object({ data: z.array(page) })
    .parse(
      await graph(
        "me/accounts?fields=id,name,access_token,tasks&limit=100",
        userToken,
      ),
    );
  const options: Account[] = [];
  for (const p of result.data) {
    try {
      checkGrants(grants, p.tasks);
    } catch (e) {
      if (e instanceof FacebookError && e.message.startsWith("Denied")) throw e;
      continue;
    }
    options.push({
      id: p.id,
      name: p.name,
      pageToken: p.access_token,
      userToken,
      expires,
      grants,
      simulated: false,
    });
  }
  if (!options.length)
    throw new FacebookError(
      "No eligible Page. Check granted scopes and Page tasks.",
    );
  return options;
}
export async function exchange(code: string, redirect: string) {
  const response = await graph(
    "oauth/access_token?" +
      new URLSearchParams({
        client_id: process.env.META_APP_ID!,
        client_secret: process.env.META_APP_SECRET!,
        redirect_uri: redirect,
        code,
      }),
    "",
  );
  const token = z
    .object({ access_token: z.string(), expires_in: z.number().positive() })
    .parse(response);
  return pages(token.access_token, Date.now() + token.expires_in * 1000);
}
export function fixtures(): Account[] {
  return ["Harbor Wash", "North Studio"].map((name, i) => ({
    name: name + " (simulated)",
    id: "demo-" + i,
    userToken: "",
    pageToken: "",
    grants: scopes,
    simulated: true,
    expires: Date.now() + 3600000,
  }));
}
export async function checkPage(account: Account, expected: PageIdentity) {
  if (account.expires <= Date.now())
    throw new FacebookError("Expired or revoked token");
  if (account.id !== expected.id || account.simulated !== expected.simulated)
    throw new FacebookError("Wrong account");
  if (account.simulated) {
    checkGrants(account.grants, ["CREATE_CONTENT", "MANAGE", "MODERATE"]);
    return account;
  }
  const fresh = (await pages(account.userToken, account.expires)).find(
    (p) => p.id === expected.id,
  );
  if (!fresh) throw new FacebookError("Wrong account");
  const identity = z
    .object({ id: z.string() })
    .parse(await graph("me?fields=id", fresh.pageToken));
  if (identity.id !== expected.id) throw new FacebookError("Wrong account");
  return fresh;
}
export async function revoke(a: Account) {
  if (a.simulated) return;
  const result = await graph("me/permissions", a.userToken, undefined, true);
  if (
    result !== true &&
    !z.object({ success: z.literal(true) }).safeParse(result).success
  )
    throw new FacebookError("Revocation not confirmed");
}
export async function post(
  account: Account,
  expected: PageIdentity,
  item: Item,
  png?: Buffer,
): Promise<Receipt> {
  if (item.channel !== "Facebook")
    throw new FacebookError("Unsupported channel");
  const a = await checkPage(account, expected).catch((e) => {
    if (e instanceof FacebookError && !e.message.startsWith("Unknown")) throw e;
    throw new FacebookError("Provider unavailable before sending", true);
  });
  const message = body(item);
  let payload: FormData | URLSearchParams;
  if (item.graphic) {
    if (!png || !item.graphic.alt.trim() || png.length > 10000000)
      throw new FacebookError("Rejected image");
    const meta = await sharp(png)
      .metadata()
      .catch(() => null);
    if (
      meta?.format !== "png" ||
      meta.width !== (item.graphic.layout === "wide" ? 1200 : 1080) ||
      meta.height !== (item.graphic.layout === "wide" ? 630 : 1080)
    )
      throw new FacebookError("Rejected image");
    payload = new FormData();
    payload.set(
      "source",
      new Blob([new Uint8Array(png)], { type: "image/png" }),
      "reviewed.png",
    );
    payload.set("message", message + "\n\n" + item.cta);
    payload.set("alt_text_custom", item.graphic.alt);
  } else payload = new URLSearchParams({ message, link: item.cta });
  const kind = item.graphic ? "photo" : "link";
  const at = new Date().toISOString();
  const page = {
    id: expected.id,
    name: expected.name,
    simulated: expected.simulated,
  };
  if (a.simulated)
    return {
      page,
      remoteId: "sim-" + randomUUID(),
      permalink: null,
      at,
      kind,
      simulated: true,
    };
  const result = z
    .object({ id: z.string(), post_id: z.string().optional() })
    .parse(
      await graph(
        a.id + (item.graphic ? "/photos" : "/feed"),
        a.pageToken,
        payload,
      ),
    );
  const remoteId = result.post_id ?? result.id;
  let permalink: string | null = null;
  try {
    const data = z
      .object({ permalink_url: z.url() })
      .parse(
        await graph(
          encodeURIComponent(remoteId) + "?fields=permalink_url",
          a.pageToken,
        ),
      );
    const url = new URL(data.permalink_url);
    if (url.protocol === "https:" && /(^|\.)facebook\.com$/i.test(url.hostname))
      permalink = url.href;
  } catch {
    /* Receipt ID remains authoritative when link access is unavailable. */
  }
  return { page, remoteId, permalink, at, kind, simulated: false };
}
