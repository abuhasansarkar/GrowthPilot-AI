import { readFileSync } from "node:fs";
const headers = JSON.parse(
  readFileSync(
    new URL("../../packages/contracts/headers.json", import.meta.url),
    "utf8",
  ),
  // proxy.ts sends the full policy with a new nonce for each page.
).filter(({ key }) => key !== "Content-Security-Policy");
export default {
  async headers() {
    const framing = ({ key }) => key === "X-Frame-Options";
    return [
      { source: "/:path*", headers: headers.filter((h) => !framing(h)) },
      // The quote form is the one page that other websites may show in a frame.
      { source: "/((?!quote/).*)", headers: headers.filter(framing) },
    ];
  },
  async rewrites() {
    const api = process.env.API_URL ?? "http://127.0.0.1:4000";
    return {
      beforeFiles: [
        ...["/api/auth/:path*", "/v1/:path*"].map((source) => ({
          source,
          destination: api + source,
        })),
        // Older browsers and search engines ask for this name.
        { source: "/favicon.ico", destination: "/icon-192.png" },
        // Apple and Google look for the app of this site here.
        {
          source: "/.well-known/apple-app-site-association",
          destination: api + "/v1/app/links/ios",
        },
        {
          source: "/.well-known/assetlinks.json",
          destination: api + "/v1/app/links/android",
        },
      ],
    };
  },
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
};
