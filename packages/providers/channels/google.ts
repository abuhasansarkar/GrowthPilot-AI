import { z } from "zod";
import { body } from "../../contracts/studio";
import {
  ahead,
  call,
  ChannelError,
  env,
  link,
  needsUrl,
  type Channel,
  type Grant,
  type Posted,
} from "./base";
// Business Profile APIs. Checked on 2026-12-30. See docs/providers.md.
const name = "Google";
const scope = "https://www.googleapis.com/auth/business.manage";
const posts = "https://mybusiness.googleapis.com/v4/";
const token = "https://oauth2.googleapis.com/token";
const localPost = z.object({
  name: z.string(),
  state: z.string().optional(),
  searchUrl: z.string().optional(),
});
export async function access(grant: Grant) {
  const { status, data } = await call(name, token, {
    form: {
      grant_type: "refresh_token",
      refresh_token: grant.refresh ?? "",
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
    },
    allow: [400],
  });
  if (status === 400)
    throw new ChannelError("Expired or revoked token (Google)");
  return z.object({ access_token: z.string() }).parse(data).access_token;
}
async function receipt(raw: unknown): Promise<Posted> {
  const p = localPost.parse(raw);
  return {
    id: p.name,
    state:
      p.state === "LIVE"
        ? "live"
        : p.state === "REJECTED"
          ? "rejected"
          : "processing",
    permalink: await link(
      async () => p.searchUrl ?? "",
      /(^|\.)google\.[a-z.]{2,6}$/i,
    ),
  };
}
export const google = (): Channel => ({
  keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  authorize: (state, redirect) =>
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      state,
      scope,
      redirect_uri: redirect,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      client_id: env("GOOGLE_CLIENT_ID"),
    }),
  async exchange(code, redirect) {
    const grant = z
      .object({
        access_token: z.string(),
        refresh_token: z.string(),
        scope: z.string(),
      })
      .parse(
        (
          await call(name, token, {
            form: {
              grant_type: "authorization_code",
              code,
              redirect_uri: redirect,
              client_id: env("GOOGLE_CLIENT_ID"),
              client_secret: env("GOOGLE_CLIENT_SECRET"),
            },
          })
        ).data,
      );
    if (!grant.scope.split(" ").includes(scope))
      throw new ChannelError("Denied scope: Business Profile");
    const accounts = [];
    const owners = z
      .object({ accounts: z.array(z.object({ name: z.string() })).default([]) })
      .parse(
        (
          await call(
            name,
            "https://mybusinessaccountmanagement.googleapis.com/v1/accounts",
            { token: grant.access_token },
          )
        ).data,
      );
    for (const owner of owners.accounts.slice(0, 20)) {
      const { locations } = z
        .object({
          locations: z
            .array(z.object({ name: z.string(), title: z.string() }))
            .default([]),
        })
        .parse(
          (
            await call(
              name,
              "https://mybusinessbusinessinformation.googleapis.com/v1/" +
                owner.name +
                "/locations?readMask=name,title&pageSize=100",
              { token: grant.access_token },
            )
          ).data,
        );
      for (const l of locations)
        accounts.push({ id: owner.name + "/" + l.name, name: l.title });
    }
    if (!accounts.length)
      throw new ChannelError(
        "No eligible location. Verify the business in Google Business Profile first.",
      );
    return {
      access: "",
      refresh: grant.refresh_token,
      expires: null,
      renew: null,
      accounts,
    };
  },
  async check(grant, account) {
    await call(name, posts + account.id + "/localPosts?pageSize=1", {
      token: await access(grant),
    });
  },
  async post({ grant, account, item, picture }) {
    const key = await ahead(name, () => access(grant));
    const { data } = await call(name, posts + account.id + "/localPosts", {
      token: key,
      json: {
        languageCode: "en-US",
        summary: body(item),
        topicType: "STANDARD",
        callToAction: { actionType: "LEARN_MORE", url: item.cta },
        ...(picture
          ? { media: [{ mediaFormat: "PHOTO", sourceUrl: needsUrl(picture) }] }
          : {}),
      },
    });
    const sent = await receipt(data);
    if (!sent.id.startsWith(account.id + "/"))
      throw new ChannelError(
        "Unknown outcome. Check the Business Profile before retrying.",
      );
    return sent;
  },
  async look(grant, account, id) {
    if (!id.startsWith(account.id + "/")) return null;
    const { status, data } = await call(name, posts + id, {
      token: await access(grant),
      allow: [404],
    });
    return status === 404 ? null : receipt(data);
  },
  async revoke(grant) {
    await call(name, "https://oauth2.googleapis.com/revoke", {
      form: { token: grant.refresh ?? "" },
      allow: [400],
    });
  },
});
