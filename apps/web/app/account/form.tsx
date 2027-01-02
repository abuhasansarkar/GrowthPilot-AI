"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, EyeOff, Mail, Navigation } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import { keptBusiness, type Business } from "../business";
import { pageAfter } from "../../../../packages/contracts/access";
import { request, rememberInvite } from "../request";
import { OpenApp } from "./open-app";
const titles = {
  login: "Welcome back",
  signup: "Create your account",
  confirm: "Confirm your email",
  forgot: "Reset your password",
  reset: "Choose a new password",
  totp: "Two-step verification",
  backup: "Use a recovery code",
};
// An invitation is answered on the first page, so it goes before any other.
const asked = () =>
  sessionStorage.getItem("invitation")
    ? ""
    : pageAfter(new URLSearchParams(location.search).get("next"));
const googleMessages = {
  missing_both: "Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are missing.",
  missing_id: "GOOGLE_CLIENT_ID is missing.",
  missing_secret: "GOOGLE_CLIENT_SECRET is missing.",
  invalid_id: "Check the Google Web application client ID format.",
  invalid_secret: "The client secret contains whitespace or a placeholder.",
};
type Mode = keyof typeof titles;
const hints: Record<Mode, string> = {
  login: "Sign in to open your workspaces.",
  signup: "We will email you a code to confirm your address.",
  confirm: "Enter the six-digit code from the email.",
  forgot: "Enter your email and we will send a reset link.",
  reset: "Use at least 12 characters.",
  totp: "Enter the six-digit code from your authenticator app.",
  backup: "Each recovery code works once.",
};
// What somebody who has just pressed "Start free" wants to read once more.
const offer = [
  "7 days free, no card needed",
  "Every tool, in one workspace",
  "Nothing goes out without your yes",
  "Afterwards it becomes read-only. Nothing is deleted",
];
const buttons = {
  login: "Sign in",
  signup: "Create account",
  confirm: "Confirm email",
  forgot: "Send reset link",
  reset: "Save password",
  totp: "Verify code",
  backup: "Verify recovery code",
};
export function AccountForm({
  live,
  invite,
  support,
}: {
  live: boolean;
  invite: boolean;
  support: string;
}) {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("login"),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [google, setGoogle] = useState<boolean>();
  const [setup, setSetup] = useState({ message: "", callback: "" });
  const [challenge, setChallenge] = useState(false);
  const [reveal, setReveal] = useState(false);
  // Kept in memory only, to sign in right after the code.
  const entered = useRef({ email: "", password: "" });
  const [pause, setPause] = useState(0);
  const [typed, setTyped] = useState<Business | null>(null),
    [invited, setInvited] = useState(false);
  // The challenge of a phone app that waits for this sign-in.
  const [app, setApp] = useState(""),
    [person, setPerson] = useState("");
  // The app gets its answer on this page. Everybody else goes to the workspace.
  const leave = (waiting = app) =>
    location.replace(
      waiting ? "/account?app=" + waiting : asked() || "/workspace",
    );
  async function signInGoogle() {
    setBusy(true);
    setError("");
    try {
      const { url } = await request<{ url: string }>(
        "/api/auth/google" +
          (app ? "?app=" + app : asked() && "?next=" + asked()),
        {},
      );
      if (new URL(url).origin !== "https://accounts.google.com")
        throw Error("Unexpected Google redirect");
      location.assign(url);
    } catch {
      setBusy(false);
      setError("Could not start Google sign-in. Try again or use email.");
    }
  }
  useEffect(() => {
    setReady(true);
    setTyped(keptBusiness());
    function handleLink() {
      rememberInvite();
      setInvited(!!sessionStorage.getItem("invitation"));
      const query = new URLSearchParams(location.search);
      const waiting = /^[\w-]{43}$/.exec(query.get("app") ?? "")?.[0] ?? "";
      setApp(waiting);
      const reset = new URLSearchParams(location.hash.slice(1)).get("reset");
      if (reset) {
        switchMode("reset");
        setToken(reset);
        history.replaceState(null, "", "/account");
        return;
      }
      if (query.get("google") === "error") {
        setError(
          "Google sign-in was canceled or unavailable. If you already use email and password, sign in that way.",
        );
        history.replaceState(null, "", "/account");
      } else if (query.has("signup")) switchMode("signup");
      else if (query.has("error")) setError("This link is invalid or expired.");
      else if (query.has("verified"))
        setMessage("Email verified. Sign in to continue.");
      else if (sessionStorage.getItem("invitation"))
        setMessage("Sign in with the invited email to review your invitation.");
      else if (asked()) setMessage("Sign in to open the page you asked for.");
      void request<{
        user: { email: string } | null;
        googleEnabled: boolean;
        googleIssue: keyof typeof googleMessages | null;
        googleCallback: string;
        challenge: boolean;
      }>("/api/auth/status")
        .then((s) => {
          setGoogle(s.googleEnabled);
          if (s.googleIssue)
            setSetup({
              message: googleMessages[s.googleIssue],
              callback: s.googleCallback,
            });
          if (s.challenge) {
            setChallenge(true);
            switchMode("totp");
            return;
          }
          if (!s.user) return;
          if (waiting) setPerson(s.user.email);
          else leave("");
        })
        .catch(() => setError("Cannot reach the server. Please reload."));
    }
    handleLink();
    window.addEventListener("hashchange", handleLink);
    return () => window.removeEventListener("hashchange", handleLink);
  }, []);
  useEffect(() => {
    if (!pause) return;
    const timer = setTimeout(() => setPause(pause - 1), 1000);
    return () => clearTimeout(timer);
  }, [pause]);
  const verified = () => location.origin + "/account?verified=1";
  // The server never tells whether an address has an account or an invitation,
  // but it does tell when no email leaves at all.
  const mailFails = async () =>
    (await request<{ mailIssue: boolean }>("/api/auth/status")).mailIssue;
  async function waitForCode() {
    switchMode(
      "confirm",
      invite
        ? "If this address is invited, a code is on its way. Check your inbox."
        : "Check your inbox. We sent a code to " + entered.current.email + ".",
    );
    setPause(30);
    if (!(await mailFails())) return;
    setMessage("");
    setError(
      "Your account is saved, but we cannot send emails right now. Try “Send a new code” in a few minutes.",
    );
  }
  async function resend() {
    setBusy(true);
    setError("");
    try {
      await request("/api/auth/send-verification-email", {
        email: entered.current.email,
        callbackURL: verified(),
      });
      await waitForCode();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function switchMode(next: Mode, info = "") {
    setMode(next);
    setError("");
    setMessage(info);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const base = "/api/auth/";
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "signup" || mode === "login")
        entered.current = {
          email: String(data.email),
          password: String(data.password),
        };
      if (mode === "signup") {
        await request(base + "sign-up/email", {
          ...data,
          callbackURL: verified(),
        });
        await waitForCode();
      } else if (mode === "confirm") {
        const { email, password } = entered.current;
        await request(base + "email-otp/verify-email", {
          email,
          otp: String(data.code).replace(/\s/g, ""),
        });
        // Somebody who signed up twice may have typed another password.
        const signedIn = await request<{ twoFactorRedirect?: boolean }>(
          base + "sign-in/email",
          { email, password },
        ).catch(() => null);
        if (signedIn && !signedIn.twoFactorRedirect) leave();
        else switchMode("login", "Email verified. Sign in to continue.");
      } else if (mode === "forgot") {
        await request(base + "request-password-reset", {
          email: data.email,
          redirectTo: location.origin + "/account",
        });
        // The address stays in the box, so a second try is one click.
        if (await mailFails())
          throw Error(
            "We cannot send emails right now, so no reset link is on its way. Try again in a few minutes.",
          );
        switchMode(
          "login",
          "If an account exists, check your inbox for a reset link. We send only a few emails per hour.",
        );
      } else if (mode === "reset") {
        await request(base + "reset-password", {
          newPassword: data.password,
          token,
        });
        switchMode("login", "Password updated. Sign in again.");
      } else {
        const result = await request<{ twoFactorRedirect?: boolean }>(
          base +
            (mode === "login"
              ? "sign-in/email"
              : mode === "backup"
                ? "two-factor/verify-backup-code"
                : "two-factor/verify-totp"),
          mode === "login" ? { ...data, callbackURL: verified() } : data,
        );
        if (result.twoFactorRedirect) switchMode("totp");
        else leave();
      }
    } catch (e) {
      // The server has just sent a new code to this address.
      if ((e as { code?: string }).code === "EMAIL_NOT_VERIFIED")
        await waitForCode().catch(() => undefined);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  // An invited client or colleague joins a team and starts no trial.
  const joining = mode === "signup" && !invite && !invited;
  const second = mode === "totp" || mode === "backup" || mode === "confirm";
  if (person) return <OpenApp challenge={app} email={person} />;
  if (!ready)
    return (
      <main className="wrap py-10" aria-busy="true">
        <div role="status">Loading…</div>
      </main>
    );
  return (
    <main className="auth">
      <div className="auth-side">
        <Link href="/" className="brandmark">
          <span>
            <Navigation aria-hidden fill="currentColor" size={18} />
          </span>
          GrowthPilot
        </Link>
        {joining ? (
          <>
            <div className="tagline">Your free week starts here.</div>
            <ul>
              {offer.map((text) => (
                <li key={text}>
                  <Check size={18} strokeWidth={2.6} aria-hidden />
                  {text}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="tagline">
              One team.
              <br />
              Distinct brands.
            </div>
            <p>
              Give each client a private workspace and choose who can open it.
            </p>
          </>
        )}
      </div>
      <div className="auth-form">
        <div>
          <h1>{titles[mode]}</h1>
          <p className="lead mt-1">{hints[mode]}</p>
          {joining && (
            <p className="hint mt-2">
              {typed
                ? "We keep “" +
                  [typed.service, typed.city].filter(Boolean).join(", ") +
                  "” for the next step."
                : offer[0] + "."}
            </p>
          )}
        </div>
        {message && (
          <p role="status" className="banner mb-0!">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="banner bad mb-0!">
            {error}
          </p>
        )}
        {invite && mode === "signup" && (
          <p className="hint">
            Sign-up is by invitation. Use the email address that was invited.
            {support && " For access, write to " + support + "."}
          </p>
        )}
        <form method="post" key={mode} onSubmit={submit}>
          {mode === "signup" && (
            <label>
              Full name
              <input name="name" autoComplete="name" required maxLength={80} />
            </label>
          )}
          {!second && mode !== "reset" && (
            <label>
              Email address
              <input
                name="email"
                autoComplete="email"
                type="email"
                required
                placeholder="you@example.com"
              />
            </label>
          )}
          {second ? (
            <label>
              {mode === "confirm"
                ? "Code from the email"
                : mode === "totp"
                  ? "Authenticator code"
                  : "Recovery code"}
              <input
                name="code"
                autoComplete="one-time-code"
                required
                {...(mode === "confirm" && {
                  inputMode: "numeric",
                  pattern: "\\s*(\\d\\s*){6}",
                  title: "Six digits",
                })}
              />
            </label>
          ) : (
            mode !== "forgot" && (
              <div className="reveal">
                <label>
                  Password
                  <input
                    name="password"
                    type={reveal ? "text" : "password"}
                    minLength={12}
                    maxLength={128}
                    required
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    placeholder="At least 12 characters"
                  />
                </label>
                <button
                  type="button"
                  aria-label={reveal ? "Hide characters" : "Show characters"}
                  aria-pressed={reveal}
                  onClick={() => setReveal(!reveal)}
                >
                  {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            )
          )}
          {mode === "login" && (
            <button
              type="button"
              className="link justify-self-end text-sm"
              onClick={() => switchMode("forgot")}
            >
              Forgot password?
            </button>
          )}
          {mode === "confirm" && (
            <p className="hint">
              Nothing there after a minute? Look in the spam folder too. Only
              the newest code works, and we send only a few emails per hour.
            </p>
          )}
          <Button disabled={busy} className="min-h-11">
            {busy ? "Working…" : buttons[mode]} <ArrowRight aria-hidden />
          </Button>
        </form>
        {(mode === "login" || mode === "signup") && (
          <div className="min-h-[92px]">
            {(google || setup.message) && (
              <>
                <div className="mb-3 flex items-center gap-3 text-[13px] text-[#4d605f]">
                  <hr className="grow border-border" />
                  or
                  <hr className="grow border-border" />
                </div>
                {google ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={busy}
                    onClick={signInGoogle}
                  >
                    Continue with Google
                  </Button>
                ) : (
                  <details className="inset text-sm">
                    <summary className="font-semibold">
                      Set up Google sign-in
                    </summary>
                    <p className="mt-2">
                      {setup.message} Save the web client settings in the
                      project .env and refresh this page after the API restarts.
                    </p>
                    <p className="mt-2 mb-1 font-semibold">Redirect URI</p>
                    <code className="code">{setup.callback}</code>
                  </details>
                )}
              </>
            )}
          </div>
        )}
        <div className="row between">
          {mode === "confirm" && (
            <button
              type="button"
              className="link text-sm"
              disabled={busy || pause > 0}
              onClick={resend}
            >
              {pause > 0
                ? "Send a new code in " + pause + " s"
                : "Send a new code"}
            </button>
          )}
          {challenge && mode === "backup" ? (
            <button className="link text-sm" onClick={() => switchMode("totp")}>
              Use an authenticator code
            </button>
          ) : (
            <button
              className="link text-sm"
              onClick={() =>
                switchMode(
                  mode === "login"
                    ? "signup"
                    : mode === "totp"
                      ? "backup"
                      : "login",
                )
              }
            >
              {mode === "login"
                ? "Create an account"
                : mode === "totp"
                  ? "Use a recovery code"
                  : "Back to sign in"}
            </button>
          )}
          {challenge && (
            <button
              className="link text-sm"
              onClick={async () => {
                await request("/api/auth/sign-out", {});
                location.replace(app ? "/account?app=" + app : "/account");
              }}
            >
              Cancel and sign out
            </button>
          )}
        </div>
        {live ? (
          <p className="row border-t border-border pt-4 text-sm">
            <Link className="link" href="/terms">
              Terms
            </Link>
            <Link className="link" href="/privacy">
              Privacy
            </Link>
            {support && (
              <a className="link" href={"mailto:" + support}>
                Contact support
              </a>
            )}
          </p>
        ) : (
          <a
            className="flex items-center gap-2 border-t border-border pt-4 text-sm text-[#4d605f] hover:underline"
            target="_blank"
            rel="noreferrer"
            href="http://127.0.0.1:58025"
          >
            <Mail size={16} aria-hidden /> Local test inbox (Mailpit)
          </a>
        )}
      </div>
    </main>
  );
}
