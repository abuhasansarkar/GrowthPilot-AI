import type { MetadataRoute } from "next";
// The address is known when the server runs, not when it is built.
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  const address = process.env.APP_URL ?? "";
  // A copy on somebody's computer has nothing for a search engine.
  if (process.env.APP_ENV === "local")
    return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // Quote forms and shared reports carry their own "noindex". A crawler has to
    // open them to see it, so they are not in this list.
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/workspace", "/account", "/api/", "/v1/"],
    },
    sitemap: address + "/sitemap.xml",
  };
}
