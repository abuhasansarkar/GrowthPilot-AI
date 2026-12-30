import { z } from "zod";
import { body, type Item } from "../../contracts/studio";
import { ahead, call, ChannelError, env, type Channel } from "./base";
// Community Management API. Checked on 2026-12-30. See docs/providers.md.
const name = "LinkedIn";
const root = "https://api.linkedin.com/rest/";
const scopes = [
  "rw_organization_admin",
  "w_organization_social",
  "r_organization_social",
];
const headers = {
  "Linkedin-Version": "202611",
  "X-Restli-Protocol-Version": "2.0.0",
};
// Without this, LinkedIn cuts the text at a reserved character.
export const escaped = (text: string) =>
  text.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => "\\" + c);
const page = (id: string) => "urn:li:organization:" + id;
const show = (urn: string) =>
  "https://www.linkedin.com/feed/update/" + urn + "/";
// The link is a card under the text, or stays in the text next to an image.
export function linkedInPost(author: string, item: Item, image?: string) {
  return {
    author: page(author),
    commentary: escaped(body(item) + (image ? "\n\n" + item.cta : "")),
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: image
      ? { media: { id: image, altText: item.graphic!.alt } }
      : {
          article: {
            source: item.cta,
            title: item.title,
            description: item.excerpt.slice(0, 250),
          },
        },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
}
export const linkedin = (): Channel => ({
  keys: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
  authorize: (state, redirect) =>
    "https://www.linkedin.com/oauth/v2/authorization?" +
    new URLSearchParams({
      state,
      redirect_uri: redirect,
      response_type: "code",
      scope: scopes.join(" "),
      client_id: env("LINKEDIN_CLIENT_ID"),
    }),
  async exchange(code, redirect) {
    const { data } = await call(
      name,
      "https://www.linkedin.com/oauth/v2/accessToken",
      {
        form: {
          grant_type: "authorization_code",
          code,
          redirect_uri: redirect,
          client_id: env("LINKEDIN_CLIENT_ID"),
          client_secret: env("LINKEDIN_CLIENT_SECRET"),
        },
      },
    );
    const token = z
      .object({ access_token: z.string(), expires_in: z.number().positive() })
      .parse(data);
    const access = token.access_token;
    const roles = z
      .object({ elements: z.array(z.object({ organization: z.string() })) })
      .parse(
        (
          await call(
            name,
            root +
              "organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=50",
            { token: access, headers },
          )
        ).data,
      );
    const accounts = [];
    for (const { organization } of roles.elements) {
      const id = organization.split(":").pop()!;
      const found = await call(name, root + "organizations/" + id, {
        token: access,
        headers,
        allow: [403, 404],
      });
      const title = z
        .object({ localizedName: z.string() })
        .safeParse(found.data).data?.localizedName;
      if (title) accounts.push({ id, name: title });
    }
    if (!accounts.length)
      throw new ChannelError(
        "No eligible Page. Sign in as an administrator of the LinkedIn Page.",
      );
    return {
      access,
      expires: Date.now() + token.expires_in * 1000,
      renew: null,
      accounts,
    };
  },
  async check(grant, account) {
    await call(name, root + "organizations/" + account.id, {
      token: grant.access,
      headers,
    });
  },
  async post({ grant, account, item, picture }) {
    const token = grant.access;
    let image: string | undefined;
    if (picture)
      image = await ahead(name, async () => {
        const { value } = z
          .object({
            value: z.object({ uploadUrl: z.url(), image: z.string() }),
          })
          .parse(
            (
              await call(name, root + "images?action=initializeUpload", {
                token,
                headers,
                json: { initializeUploadRequest: { owner: page(account.id) } },
              })
            ).data,
          );
        const to = new URL(value.uploadUrl);
        if (to.protocol !== "https:" || !/\.linkedin\.com$/.test(to.hostname))
          throw new ChannelError("Rejected image. Unexpected upload address");
        await call(name, to.href, {
          method: "PUT",
          token,
          bytes: picture.jpeg,
          headers: { "Content-Type": "image/jpeg" },
        });
        return value.image;
      });
    const sent = await call(name, root + "posts", {
      token,
      headers,
      json: linkedInPost(account.id, item, image),
    });
    const id = sent.headers.get("x-restli-id") ?? "";
    if (!/^urn:li:(share|ugcPost):\d+$/.test(id))
      throw new ChannelError(
        "Unknown outcome. Check the LinkedIn Page before retrying.",
      );
    return { id, permalink: show(id), state: "live" };
  },
  async look(grant, account, id) {
    const { status, data } = await call(
      name,
      root + "posts/" + encodeURIComponent(id),
      { token: grant.access, headers, allow: [404] },
    );
    const found = z
      .object({ author: z.string(), lifecycleState: z.string() })
      .safeParse(data).data;
    if (status === 404 || found?.author !== page(account.id)) return null;
    return {
      id,
      permalink: show(id),
      state: found.lifecycleState === "PUBLISHED" ? "live" : "processing",
    };
  },
});
