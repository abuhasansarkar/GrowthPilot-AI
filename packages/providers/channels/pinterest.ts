import { z } from "zod";
import { body } from "../../contracts/studio";
import {
  ahead,
  call,
  ChannelError,
  day,
  env,
  type Channel,
  type Grant,
} from "./base";
// Pinterest API v5. Checked on 2026-12-30. See docs/providers.md.
const name = "Pinterest";
const root = "https://api.pinterest.com/v5/";
const scopes =
  "boards:read,boards:write,pins:read,pins:write,user_accounts:read";
const pin = z.object({ id: z.string(), board_id: z.string().nullish() });
const show = (id: string) => "https://www.pinterest.com/pin/" + id + "/";
const basic = () => ({
  Authorization:
    "Basic " +
    Buffer.from(
      env("PINTEREST_APP_ID") + ":" + env("PINTEREST_APP_SECRET"),
    ).toString("base64"),
});
async function sign(form: Record<string, string>, prior?: Grant) {
  const t = z
    .object({
      access_token: z.string(),
      refresh_token: z.string().optional(),
      expires_in: z.number().positive(),
      refresh_token_expires_in: z.number().positive().optional(),
    })
    .parse(
      (await call(name, root + "oauth/token", { headers: basic(), form })).data,
    );
  return {
    access: t.access_token,
    refresh: t.refresh_token ?? prior?.refresh,
    expires: Date.now() + (t.refresh_token_expires_in ?? t.expires_in) * 1000,
    // The access token is the shorter one. It is replaced well before its end.
    renew: Date.now() + t.expires_in * 1000 - 10 * day,
  };
}
export const pinterest = (): Channel => ({
  keys: ["PINTEREST_APP_ID", "PINTEREST_APP_SECRET"],
  authorize: (state, redirect) =>
    "https://www.pinterest.com/oauth/?" +
    new URLSearchParams({
      state,
      redirect_uri: redirect,
      response_type: "code",
      scope: scopes,
      client_id: env("PINTEREST_APP_ID"),
    }),
  async exchange(code, redirect) {
    const grant = await sign({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirect,
      continuous_refresh: "true",
    });
    const { items } = z
      .object({
        items: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            privacy: z.string().nullish(),
          }),
        ),
      })
      .parse(
        (
          await call(name, root + "boards?page_size=100", {
            token: grant.access,
          })
        ).data,
      );
    const accounts = items
      .filter((b) => (b.privacy ?? "PUBLIC") === "PUBLIC")
      .map((b) => ({ id: b.id, name: b.name }));
    if (!accounts.length)
      throw new ChannelError("No eligible board. Create a public board first.");
    return { ...grant, accounts };
  },
  async renew(grant) {
    return {
      ...grant,
      ...(await sign(
        { grant_type: "refresh_token", refresh_token: grant.refresh ?? "" },
        grant,
      )),
    };
  },
  async check(grant, account) {
    await call(name, root + "boards/" + encodeURIComponent(account.id), {
      token: grant.access,
    });
  },
  async post({ grant, account, item, picture }) {
    if (!picture) throw new ChannelError("Rejected image");
    await ahead(name, () => this.check(grant, account));
    const { data } = await call(name, root + "pins", {
      token: grant.access,
      json: {
        board_id: account.id,
        title: item.title,
        description: body(item),
        link: item.cta,
        alt_text: picture.alt,
        media_source: {
          source_type: "image_base64",
          content_type: "image/jpeg",
          data: picture.jpeg.toString("base64"),
        },
      },
    });
    const { id } = pin.parse(data);
    return { id, permalink: show(id), state: "live" };
  },
  async look(grant, account, id) {
    const { status, data } = await call(
      name,
      root + "pins/" + encodeURIComponent(id),
      { token: grant.access, allow: [404] },
    );
    const found = pin.safeParse(data).data;
    return status === 404 || found?.board_id !== account.id
      ? null
      : { id, permalink: show(id), state: "live" };
  },
  async revoke(grant) {
    await call(name, root + "oauth/token/revoke", {
      headers: basic(),
      form: { token: grant.refresh ?? grant.access },
      allow: [400],
    });
  },
});
