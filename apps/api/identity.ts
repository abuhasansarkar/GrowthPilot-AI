import { ownerAccess } from "../../packages/contracts/owner-security";
import { betterAuth } from "better-auth";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { googleConfig, googleIssue } from "./google";
import { twoFactor } from "better-auth/plugins";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { Pool } from "pg";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { sendMail } from "../../packages/providers/mail";
import { assertReady } from "../../packages/providers/environment";
import { report } from "../../packages/providers/errors";

export const origin = z.url().parse(process.env.APP_URL);
assertReady("api");
const local = process.env.APP_ENV === "local";
// Behind our own proxy every connection comes from one address. The proxy adds
// the visitor's address last, and anything before it can be forged.
export function visitor(req: Pick<Request, "headers" | "socket">) {
  const forwarded = req.headers["x-forwarded-for"];
  return (
    (process.env.TRUST_PROXY === "true" &&
      String(forwarded ?? "")
        .split(",")
        .at(-1)
        ?.trim()) ||
    req.socket.remoteAddress
  );
}
const normal = (email: string) => email.trim().toLowerCase();
export async function maySignUp(email: string) {
  if (local || process.env.SIGNUP_MODE === "open") return true;
  const listed = (process.env.SIGNUP_EMAILS ?? "").split(",").map(normal);
  if (listed.includes(normal(email))) return true;
  const { rows } = await pool.query("SELECT invited($1) AS ok", [email]);
  return rows[0].ok === true;
}
export const sendLink = (to: string, subject: string, url: string) =>
  sendMail(
    to,
    subject,
    subject +
      "\n\n" +
      url +
      "\n\nIf you did not request this, ignore this message.",
  );
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
});
// Without a listener, a database restart would stop the whole API.
pool.on("error", (e) => report(e, "database pool"));
const google = googleConfig(process.env);
export const auth = betterAuth({
  socialProviders: google ? { google } : {},
  account: { accountLinking: { enabled: false }, updateAccountOnSignIn: false },
  onAPIError: { errorURL: origin + "/account?google=error" },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (
        ctx.path === "/two-factor/enable" &&
        ctx.body?.method &&
        ctx.body.method !== "totp"
      )
        throw new APIError("BAD_REQUEST");
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (
        !["/two-factor/verify-totp", "/two-factor/verify-backup-code"].includes(
          ctx.path,
        )
      )
        return;
      const result = z
        .object({ token: z.string().min(1) })
        .safeParse(ctx.context.returned);
      if (!result.success) return;
      const token = ctx.context.newSession?.session.token ?? result.data.token;
      await pool.query(
        'UPDATE "session" SET google_mfa_verified=true WHERE token=$1',
        [token],
      );
    }),
  },
  appName: "GrowthPilot",
  baseURL: origin,
  secret: z.string().min(32).parse(process.env.SESSION_SECRET),
  database: pool,
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!(await maySignUp(user.email)))
            throw new APIError("FORBIDDEN", {
              message:
                "Sign-up needs an invitation. Ask the workspace owner or our support.",
            });
        },
      },
    },
  },
  trustedOrigins: [origin],
  rateLimit: { enabled: true, window: 60, max: 100 },
  advanced: { ipAddress: { ipAddressHeaders: ["x-local-peer"] } },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }) => {
      if (await isGoogle(user.id)) return;
      await sendLink(
        user.email,
        "Reset your password",
        origin + "/account#reset=" + encodeURIComponent(token),
      );
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) =>
      sendLink(user.email, "Verify your email", url),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: false },
  },
  plugins: [twoFactor({ issuer: "GrowthPilot", allowPasswordless: true })],
});
async function isGoogle(id: string) {
  return !!(
    await pool.query(
      'SELECT 1 FROM account WHERE "userId"=$1 AND "providerId"=\'google\'',
      [id],
    )
  ).rowCount;
}
async function sessionInfo(headers: Headers) {
  const s = await auth.api.getSession({ headers });
  if (!s?.user.emailVerified) return null;
  const social = await isGoogle(s.user.id);
  const challenge =
    social &&
    s.user.twoFactorEnabled &&
    !(
      await pool.query(
        'SELECT 1 FROM "session" WHERE id=$1 AND google_mfa_verified',
        [s.session.id],
      )
    ).rowCount;
  return {
    user: s.user,
    sessionId: s.session.id,
    google: social,
    challenge: !!challenge,
  };
}
const handle = toNodeHandler(auth);
const allowed =
  /^\/api\/auth\/(sign-up\/email|sign-in\/email|sign-out|verify-email|get-session|request-password-reset|reset-password(?:\/[\w-]+)?|revoke-other-sessions|two-factor\/(enable|verify-totp|verify-backup-code))$/;
export async function identityHandler(req: Request, res: Response) {
  req.headers["x-local-peer"] = visitor(req);
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" && req.headers.origin !== origin)
    return res.sendStatus(403);
  if (req.method === "GET" && req.path === "/api/auth/status") {
    const session = await sessionInfo(fromNodeHeaders(req.headers));
    return res.json({
      googleEnabled: !!google,
      googleIssue: local ? googleIssue(process.env) : null,
      googleCallback: origin + "/api/auth/callback/google",
      challenge: session?.challenge ?? false,
      user:
        session && !session.challenge
          ? {
              id: session.user.id,
              email: session.user.email,
              mfa: !!session.user.twoFactorEnabled,
              mfaReminder: !ownerAccess(session.user),
              google: session.google,
            }
          : null,
    });
  }
  if (google && req.path === "/api/auth/google" && req.method === "POST") {
    const result = await auth.api.signInSocial({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      body: {
        provider: "google",
        disableRedirect: true,
        callbackURL: origin + "/workspace",
        errorCallbackURL: origin + "/account?google=error",
      },
    });
    if (!result.ok)
      return res
        .status(result.status)
        .json({ message: "Unable to start Google sign-in." });
    res.setHeader("Set-Cookie", result.headers.getSetCookie());
    return res.json({ url: (await result.json()).url });
  }
  if (
    google &&
    req.path === "/api/auth/callback/google" &&
    req.method === "GET"
  ) {
    if (typeof req.query.state !== "string" || !req.query.state)
      return res.redirect(origin + "/account?google=error");
    return handle(req, res);
  }
  if (req.path === "/api/auth/two-factor/enable") {
    const session = await sessionInfo(fromNodeHeaders(req.headers));
    if (!session || session.challenge || session.user.twoFactorEnabled)
      return res.sendStatus(403);
  }
  if (!allowed.test(req.path)) return res.sendStatus(404);
  return handle(req, res);
}
export async function principal(req: Request) {
  if (req.method !== "GET" && req.headers.origin !== origin)
    throw new ForbiddenException();
  const headers = fromNodeHeaders(req.headers);
  const session = await sessionInfo(headers);
  if (!session || session.challenge) throw new UnauthorizedException();
  return {
    ...session.user,
    checkWrite:
      req.method !== "GET" &&
      !/\/(billing|access|render|disconnect|revoke|pause|cancel|close)$/.test(
        req.path,
      ),
    sessionId: session.sessionId,
    google: session.google,
    headers,
  };
}
export type Actor = Awaited<ReturnType<typeof principal>>;
