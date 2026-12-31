import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { body } from "../../contracts/studio";
import {
  ahead,
  call,
  ChannelError,
  day,
  env,
  link,
  needsUrl,
  type Channel,
} from "./base";
// Threads API. Checked on 2026-12-30. See docs/providers.md.
const name = "Threads";
const root = "https://graph.threads.com/";
const host = /(^|\.)threads\.(com|net)$/i;
const lasting = z.object({
  access_token: z.string(),
  expires_in: z.number().positive(),
});
const dates = (seconds: number) => ({
  expires: Date.now() + seconds * 1000,
  renew: Date.now() + seconds * 1000 - 20 * day,
});
// Threads documents the token as a parameter and not as a header.
const get = async (
  path: string,
  fields: string,
  access_token: string,
  allow?: number[],
) =>
  (
    await call(
      name,
      root +
        "v1.0/" +
        path +
        "?" +
        new URLSearchParams({ fields, access_token }),
      { allow },
    )
  ).data;
const show = (id: string, token: string) =>
  get(encodeURIComponent(id), "id,permalink", token, [400, 404]);
const thread = z.object({ id: z.string(), permalink: z.string().nullish() });
export const threads = (wait = 5000): Channel => ({
  keys: ["THREADS_APP_ID", "THREADS_APP_SECRET"],
  authorize: (state, redirect) =>
    "https://threads.com/oauth/authorize?" +
    new URLSearchParams({
      state,
      redirect_uri: redirect,
      response_type: "code",
      scope: "threads_basic,threads_content_publish",
      client_id: env("THREADS_APP_ID"),
    }),
  async exchange(code, redirect) {
    const short = z.object({ access_token: z.string() }).parse(
      (
        await call(name, root + "oauth/access_token", {
          form: {
            grant_type: "authorization_code",
            code,
            redirect_uri: redirect,
            client_id: env("THREADS_APP_ID"),
            client_secret: env("THREADS_APP_SECRET"),
          },
        })
      ).data,
    );
    const token = lasting.parse(
      (
        await call(
          name,
          root +
            "access_token?" +
            new URLSearchParams({
              grant_type: "th_exchange_token",
              client_secret: env("THREADS_APP_SECRET"),
              access_token: short.access_token,
            }),
        )
      ).data,
    );
    const me = z
      .object({ id: z.string(), username: z.string() })
      .parse(await get("me", "id,username", token.access_token));
    return {
      access: token.access_token,
      ...dates(token.expires_in),
      accounts: [{ id: me.id, name: "@" + me.username }],
    };
  },
  async renew(grant) {
    const token = lasting.parse(
      (
        await call(
          name,
          root +
            "refresh_access_token?" +
            new URLSearchParams({
              grant_type: "th_refresh_token",
              access_token: grant.access,
            }),
        )
      ).data,
    );
    return { ...grant, access: token.access_token, ...dates(token.expires_in) };
  },
  async check(grant, account) {
    const me = z
      .object({ id: z.string() })
      .parse(await get("me", "id", grant.access));
    if (me.id !== account.id) throw new ChannelError("Wrong account");
  },
  async post({ grant, account, item, picture }) {
    const token = grant.access;
    const creation = await ahead(name, async () => {
      const { id } = z.object({ id: z.string() }).parse(
        (
          await call(name, root + "v1.0/" + account.id + "/threads", {
            form: {
              access_token: token,
              text: body(item) + "\n\n" + item.cta,
              ...(picture
                ? {
                    media_type: "IMAGE",
                    image_url: needsUrl(picture),
                    alt_text: picture.alt,
                  }
                : { media_type: "TEXT" }),
            },
          })
        ).data,
      );
      for (let i = 0; i < 12; i++) {
        if (i) await pause(wait);
        const { status } = z
          .object({ status: z.string() })
          .parse(await get(id, "status", token));
        if (status === "FINISHED") return id;
        if (status !== "IN_PROGRESS")
          throw new ChannelError(
            "Rejected image. Threads could not process the post",
          );
      }
      throw new ChannelError("Threads needs more time for the post", true);
    });
    const { id } = z.object({ id: z.string() }).parse(
      (
        await call(name, root + "v1.0/" + account.id + "/threads_publish", {
          form: { access_token: token, creation_id: creation },
        })
      ).data,
    );
    return {
      id,
      state: "live",
      permalink: await link(
        async () => thread.parse(await show(id, token)).permalink ?? "",
        host,
      ),
    };
  },
  async look(grant, _, id) {
    const found = thread.safeParse(await show(id, grant.access)).data;
    if (found?.id !== id) return null;
    return {
      id,
      state: "live",
      permalink: await link(async () => found.permalink ?? "", host),
    };
  },
});
