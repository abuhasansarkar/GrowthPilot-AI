export default {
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
