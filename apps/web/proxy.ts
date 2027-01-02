import { NextResponse, type NextRequest } from "next/server";
// Only scripts that carry this request's number may run. Next.js adds it itself.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const live = !!process.env.APP_ENV && process.env.APP_ENV !== "local";
  // A business shows its quote form on its own website. No other page can be framed.
  const shared = request.nextUrl.pathname.startsWith("/quote/");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React and Radix set element styles, which a nonce cannot cover.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${shared ? "*" : "'none'"}`,
    ...(live ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  // A layout cannot see its own address. The sign-in leads back to it.
  headers.set("x-page", request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  if (live)
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  return response;
}
export const config = {
  matcher: [
    {
      source:
        "/((?!api|v1|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|webp|ico|woff2)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
