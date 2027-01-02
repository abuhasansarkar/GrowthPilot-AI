import type { MetadataRoute } from "next";
import { en } from "./en";
export const dynamic = "force-dynamic";
export default function sitemap(): MetadataRoute.Sitemap {
  const address = process.env.APP_URL ?? "";
  return ["", ...Object.keys({ ...en.menu, ...en.more, ...en.links })]
    .filter((page) => !["account", "workspace", "status"].includes(page))
    .filter((page, i, all) => all.indexOf(page) === i)
    .map((page) => ({ url: address + "/" + page }));
}
