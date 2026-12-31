import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { body } from "../../contracts/studio";
import { graph, longLived, version } from "../facebook";
import { ahead, ChannelError, env, link, needsUrl, type Channel } from "./base";
// Instagram API with Facebook Login. Checked on 2026-12-30. See docs/providers.md.
const name = "Instagram";
const scopes = [
  "instagram_basic",
  "instagram_content_publish",
  "pages_show_list",
  "pages_read_engagement",
];
const media = z.object({ id: z.string(), permalink: z.string().nullish() });
const show = (id: string, token: string) =>
  graph(encodeURIComponent(id) + "?fields=id,permalink", token);
export const instagram = (wait = 3000): Channel => ({
  keys: ["META_APP_ID", "META_APP_SECRET"],
  authorize: (state, redirect) =>
    "https://www.facebook.com/" +
    version +
    "/dialog/oauth?" +
    new URLSearchParams({
      state,
      redirect_uri: redirect,
      response_type: "code",
      scope: scopes.join(","),
      client_id: env("META_APP_ID"),
    }),
  async exchange(code, redirect) {
    const { token } = await longLived(code, redirect);
    const granted = z
      .object({
        data: z.array(z.object({ permission: z.string(), status: z.string() })),
      })
      .parse(await graph("me/permissions", token))
      .data.filter((p) => p.status === "granted")
      .map((p) => p.permission);
    const missing = scopes.filter((s) => !granted.includes(s));
    if (missing.length)
      throw new ChannelError("Denied scope: " + missing.join(", "));
    const { data } = z
      .object({
        data: z.array(
          z.object({
            access_token: z.string(),
            instagram_business_account: z
              .object({ id: z.string(), username: z.string().optional() })
              .nullish(),
          }),
        ),
      })
      .parse(
        await graph(
          "me/accounts?fields=access_token,instagram_business_account{id,username}&limit=100",
          token,
        ),
      );
    const accounts = data.flatMap((p) =>
      p.instagram_business_account
        ? [
            {
              id: p.instagram_business_account.id,
              name:
                "@" +
                (p.instagram_business_account.username ??
                  p.instagram_business_account.id),
              token: p.access_token,
            },
          ]
        : [],
    );
    if (!accounts.length)
      throw new ChannelError(
        "No eligible account. Link a professional Instagram account to a Facebook Page that you manage.",
      );
    // A Page token from a long sign-in has no end date.
    return { access: token, expires: null, renew: null, accounts };
  },
  async check(_, account) {
    const found = z
      .object({ id: z.string() })
      .parse(
        await graph(
          encodeURIComponent(account.id) + "?fields=id",
          account.token!,
        ),
      );
    if (found.id !== account.id) throw new ChannelError("Wrong account");
  },
  async post({ account, item, picture }) {
    const token = account.token!;
    if (!picture) throw new ChannelError("Rejected image");
    const creation = await ahead(name, async () => {
      const { id } = z.object({ id: z.string() }).parse(
        await graph(
          account.id + "/media",
          token,
          new URLSearchParams({
            image_url: needsUrl(picture),
            caption: body(item) + "\n\n" + item.cta,
            alt_text: picture.alt,
          }),
        ),
      );
      for (let i = 0; i < 20; i++) {
        if (i) await pause(wait);
        const { status_code } = z
          .object({ status_code: z.string() })
          .parse(await graph(id + "?fields=status_code", token));
        if (status_code === "FINISHED") return id;
        if (status_code !== "IN_PROGRESS")
          throw new ChannelError(
            "Rejected image. Instagram could not process it",
          );
      }
      throw new ChannelError(
        "Instagram needs more time to process the image",
        true,
      );
    });
    const { id } = z
      .object({ id: z.string() })
      .parse(
        await graph(
          account.id + "/media_publish",
          token,
          new URLSearchParams({ creation_id: creation }),
        ),
      );
    return {
      id,
      state: "live",
      permalink: await link(
        async () => media.parse(await show(id, token)).permalink ?? "",
        /(^|\.)instagram\.com$/i,
      ),
    };
  },
  async look(_, account, id) {
    const found = media.parse(await show(id, account.token!));
    if (found.id !== id) return null;
    return {
      id,
      state: "live",
      permalink: await link(
        async () => found.permalink ?? "",
        /(^|\.)instagram\.com$/i,
      ),
    };
  },
});
