import { openAfterEnd } from "../../packages/contracts/billing";
import { pageAfter } from "../../packages/contracts/access";
import { browserStart } from "../../packages/contracts/app";
import { ownerAccess } from "../../packages/contracts/owner-security";
import { betterAuth } from "better-auth";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { googleConfig, googleIssue } from "./google";
import { emailOTP, twoFactor } from "better-auth/plugins";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { createHmac } from "node:crypto";
import { Pool } from "pg";
import {
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  EmailError,
  sendEmail,
  sendMail,
  staysLocal,
} from "../../packages/providers/mail";
import { plainName, systemEmail } from "../../packages/contracts/system-mail";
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
export const listed = (emails = "", email: string) =>
  emails.split(",").map(normal).includes(normal(email));
export async function maySignUp(email: string) {
  if (local || process.env.SIGNUP_MODE === "open") return true;
  if (listed(process.env.SIGNUP_EMAILS, email)) return true;
  const { rows } = await pool.query("SELECT invited($1) AS ok", [email]);
  return rows[0].ok === true;
}
export const sendInvitation = (
  to: string,
  { name, by, role, url }: Record<"name" | "by" | "role" | "url", string>,
) =>
  sendMail(
    to,
    "Join " + plainName(name) + " on GrowthPilot",
    [
      by +
        " invites you to work on " +
        plainName(name) +
        (role === "editor" ? " as an " : " as a ") +
        role +
        ".",
      "Accept the invitation:\n" + url,
      "It works for 48 hours and only for this email address. If you do not know who this is, ignore this message.",
    ].join("\n\n"),
  );
// The library answers a sign-up the same way with and without its email, so the
// website asks here. It is about our mail server and never about one address.
let mailIssue = false;
// Nobody can fill the inbox of somebody else, not even slowly. An email that is
// not sent changes nothing, so the last code or link stays valid.
// A reset has no limit for the day. A stranger could use it up and keep a
// customer out, while a link works for an hour, as long as the hourly limit.
const mailCaps = {
  verification: { "": [3, 60], "hour:": [6, 3600], "day:": [15, 86400] },
  reset: { "": [3, 60], "hour:": [6, 3600] },
} satisfies Record<string, Record<string, [max: number, seconds: number]>>;
async function deliver(
  kind: keyof typeof mailCaps,
  user: { id: string; email: string },
  compose: () => Promise<{ subject: string; text: string }>,
) {
  try {
    const { throttle } = await import("./limits");
    for (const [key, [max, seconds]] of Object.entries(mailCaps[kind]))
      await throttle(kind + ":" + key + user.id, max, seconds);
    const message = await compose();
    const { id, live } = await sendEmail({
      to: user.email,
      ...message,
      html: systemEmail(message.text),
    });
    mailIssue = false;
    // Accepted by the mail server. What follows is visible in its history only.
    console.log(
      JSON.stringify({
        event: kind + "_email",
        at: new Date().toISOString(),
        id,
        live,
      }),
    );
  } catch (e) {
    if (e instanceof HttpException && e.getStatus() === 429) return;
    // A single address that the server refuses says nothing about the others.
    if (!(e instanceof EmailError) || !["refused", "invalid"].includes(e.code))
      mailIssue = true;
    report(e, kind + " email");
  }
}
const codeMinutes = 30;
const newCode = (email: string): Promise<string> =>
  auth.api.createVerificationOTP({
    body: { email, type: "email-verification" },
  });
// A code works on every device. A link to this computer opens nowhere else and
// can look like phishing, so it stays out of an email that leaves.
async function sendVerification(
  user: { id: string; email: string },
  url: string,
  known = false,
) {
  const reachable =
    staysLocal(user.email) ||
    !["127.0.0.1", "localhost"].includes(new URL(origin).hostname);
  await deliver("verification", user, async () => ({
    subject: "Verify your email for GrowthPilot",
    text: [
      "Your code is " + (await newCode(user.email)),
      "Enter it on the GrowthPilot sign-in page. It works for " +
        codeMinutes +
        " minutes, and a newer email replaces it.",
      ...(reachable && url ? ["Confirm without the code:\n" + url] : []),
      ...(known
        ? [
            "You had already started an account with this address, and its first password still counts. If you no longer know it, choose Forgot password after this step.",
          ]
        : []),
      "If you did not request this, ignore this message.",
    ].join("\n\n"),
  }));
}
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
});
// Without a listener, a database restart would stop the whole API.
pool.on("error", (e) => report(e, "database pool"));
const google = googleConfig(process.env);
export const googleReady = !!google;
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
    // Somebody who lost the first email signs up again and waits for a new one.
    onExistingUserSignUp: async ({ user }) => {
      if (!user.emailVerified) await sendVerification(user, "", true);
    },
    sendResetPassword: async ({ user, token }) => {
      if (await isGoogle(user.id)) return;
      await deliver("reset", user, async () => ({
        subject: "Reset your password",
        text: [
          "You can choose a new password for GrowthPilot now. The link works for one hour.",
          "Choose a new password:\n" +
            origin +
            "/account#reset=" +
            encodeURIComponent(token),
          "If you did not request this, ignore this message. Your password stays the same.",
        ].join("\n\n"),
      }));
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => sendVerification(user, url),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: false },
  },
  plugins: [
    twoFactor({ issuer: "GrowthPilot", allowPasswordless: true }),
    // Codes confirm an address and nothing else. The list of allowed paths below
    // keeps the sign-in and password routes of this plugin closed.
    emailOTP({
      expiresIn: codeMinutes * 60,
      storeOTP: "hashed",
      rateLimit: { window: 60, max: 10 },
      sendVerificationOTP: async () => {
        throw Error("Codes are sent by sendVerification");
      },
    }),
  ],
});
async function isGoogle(id: string) {
  return !!(
    await pool.query(
      'SELECT 1 FROM account WHERE "userId"=$1 AND "providerId"=\'google\'',
      [id],
    )
  ).rowCount;
}
export async function cookieNames() {
  const { authCookies, createAuthCookie } = await auth.$context;
  return {
    session: authCookies.sessionToken.name,
    challenge: createAuthCookie("two_factor").name,
  };
}
// An app sends its token in a header. A website cannot do that for a visitor.
async function appCookie(req: Pick<Request, "headers">) {
  const token = /^Bearer ([\w%.+/=-]{40,400})$/i.exec(
    req.headers.authorization ?? "",
  )?.[1];
  return token && (await cookieNames()).session + "=" + token;
}
// A new session for a person who is already signed in on the website.
export async function createToken(user: { id: string; mfa: boolean }) {
  const { internalAdapter, secret } = await auth.$context;
  const { id, token } = await internalAdapter.createSession(user.id, false, {
    userAgent: "GrowthPilot app",
  });
  // That person has passed the second step of this sign-in on the website.
  if (user.mfa)
    await pool.query(
      'UPDATE "session" SET google_mfa_verified=true WHERE id=$1',
      [id],
    );
  // The same signature that the session cookie of a browser has.
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(token + "." + signature);
}
export const sessionOf = async (token: string) =>
  sessionInfo(
    new Headers({ Cookie: (await cookieNames()).session + "=" + token }),
  );
export const profileOf = (s: {
  user: {
    id: string;
    email: string;
    createdAt: Date;
    twoFactorEnabled?: boolean | null;
  };
  google: boolean;
}) => ({
  id: s.user.id,
  email: s.user.email,
  mfa: !!s.user.twoFactorEnabled,
  mfaReminder: !ownerAccess(s.user),
  google: s.google,
});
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
    expiresAt: s.session.expiresAt,
    google: social,
    challenge: !!challenge,
  };
}
const handle = toNodeHandler(auth);
const allowed =
  /^\/api\/auth\/(sign-up\/email|sign-in\/email|sign-out|verify-email|send-verification-email|email-otp\/verify-email|get-session|request-password-reset|reset-password(?:\/[\w-]+)?|revoke-other-sessions|two-factor\/(enable|verify-totp|verify-backup-code))$/;
export async function identityHandler(req: Request, res: Response) {
  req.headers["x-local-peer"] = visitor(req);
  res.setHeader("Cache-Control", "private, no-store");
  const cookie = await appCookie(req);
  if (cookie) {
    req.headers.cookie = cookie;
    delete req.headers.authorization;
  }
  // A browser names the calling site in every write. An app sends no origin and
  // no cookie, so there is nothing that another website could misuse.
  if (cookie || (!req.headers.origin && !req.headers.cookie))
    req.headers.origin = origin;
  if (req.method !== "GET" && req.headers.origin !== origin)
    return res.sendStatus(403);
  if (req.method === "GET" && req.path === "/api/auth/status") {
    const session = await sessionInfo(fromNodeHeaders(req.headers));
    return res.json({
      googleEnabled: !!google,
      googleIssue: local ? googleIssue(process.env) : null,
      googleCallback: origin + "/api/auth/callback/google",
      mailIssue,
      challenge: session?.challenge ?? false,
      user: session && !session.challenge ? profileOf(session) : null,
    });
  }
  if (google && req.path === "/api/auth/google" && req.method === "POST") {
    // An app that waits for this sign-in gets its person back on this page.
    const app = browserStart.shape.challenge.safeParse(req.query.app).data;
    const result = await auth.api.signInSocial({
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
      body: {
        provider: "google",
        disableRedirect: true,
        callbackURL:
          origin +
          (app
            ? "/account?app=" + app
            : pageAfter(req.query.next) || "/workspace"),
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
  const cookie = await appCookie(req);
  if (!cookie && req.method !== "GET" && req.headers.origin !== origin)
    throw new ForbiddenException();
  const headers = fromNodeHeaders(req.headers);
  // The token replaces any cookie that the phone kept.
  if (cookie) headers.set("cookie", cookie);
  const session = await sessionInfo(headers);
  if (!session || session.challenge) throw new UnauthorizedException();
  return {
    ...session.user,
    checkWrite: req.method !== "GET" && !openAfterEnd(req.path),
    // The return from a provider is a GET too, but it saves the new connection.
    reading: req.method === "GET" && !req.path.endsWith("/callback"),
    sessionId: session.sessionId,
    expiresAt: session.expiresAt,
    google: session.google,
    app: !!cookie,
    headers,
  };
}
export type Actor = Awaited<ReturnType<typeof principal>>;
