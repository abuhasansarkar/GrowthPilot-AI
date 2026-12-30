import type { Catalog } from "../../contracts/review";
import type { Logins, Platform } from "../../contracts/website";
import * as wp from "../wordpress";
import { flow, reason, type Cms } from "./base";
import { ghost } from "./ghost";
import { shopify } from "./shopify";
import { webflow } from "./webflow";
import { wix } from "./wix";
export type { Cms, Picture } from "./base";
export { reason };
// WordPress keeps its own stricter checks of revisions, media and the author.
export const wordpressCms = (call: wp.Transport): Cms => ({
  deliver: (target, item, remote, picture) =>
    wp.deliver(call, target, item, remote, picture?.png),
  inspect: (target, item, remote) => wp.inspectPost(call, target, item, remote),
});
type Site = { cms: Cms; catalog: () => Promise<Catalog> };
export function openSite<P extends Platform>(
  platform: P,
  site: string,
  login: Logins[P],
): Site {
  if (platform === "wordpress") {
    const call = wp.transport(site, {
      mode: "site",
      ...(login as Logins["wordpress"]),
    });
    return { cms: wordpressCms(call), catalog: () => wp.catalog(site, call) };
  }
  const { driver, catalog } =
    platform === "shopify"
      ? shopify(login as Logins["shopify"])
      : platform === "webflow"
        ? webflow(login as Logins["webflow"])
        : platform === "ghost"
          ? ghost(login as Logins["ghost"])
          : wix(login as Logins["wix"]);
  return { cms: flow(driver), catalog: () => catalog(site) };
}
