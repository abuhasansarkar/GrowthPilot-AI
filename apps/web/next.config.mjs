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
    return [{ source: "/:path*", headers }];
  },
  async rewrites() {
    const api = process.env.API_URL ?? "http://127.0.0.1:4000";
    return {
      beforeFiles: ["/api/auth/:path*", "/v1/:path*"].map((source) => ({
        source,
        destination: api + source,
      })),
    };
  },
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
};
