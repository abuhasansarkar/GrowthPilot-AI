"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Navigation, ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import { request, rememberInvite } from "../request";
const titles = {
  login: "Welcome back",
  signup: "Create your account",
  forgot: "Reset your password",
  reset: "Choose a new password",
  totp: "Two-step verification",
  backup: "Use a recovery code",
};
const googleMessages = {
  missing_both: "Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are missing.",
  missing_id: "GOOGLE_CLIENT_ID is missing.",
  missing_secret: "GOOGLE_CLIENT_SECRET is missing.",
  invalid_id: "Check the Google Web application client ID format.",
  invalid_secret: "The client secret contains whitespace or a placeholder.",
};
type Mode = keyof typeof titles;
const buttons = {
  login: "Sign in",
  signup: "Create account",
  forgot: "Send reset link",
  reset: "Save password",
  totp: "Verify code",
  backup: "Verify recovery code",
};
export default function Account() {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("login"),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [google, setGoogle] = useState<boolean>();
  const [setup, setSetup] = useState({ message: "", callback: "" });
  const [challenge, setChallenge] = useState(false);
  async function signInGoogle() {
    setBusy(true);
    setError("");
    try {
      const { url } = await request<{ url: string }>("/api/auth/google", {});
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
    function handleLink() {
      rememberInvite();
      const query = new URLSearchParams(location.search);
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
      } else if (query.has("error"))
        setError("This link is invalid or expired.");
      else if (query.has("verified"))
        setMessage("Email verified. Sign in to continue.");
      else if (sessionStorage.getItem("invitation"))
        setMessage("Sign in with the invited email to review your invitation.");
      void request<{
        user: unknown;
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
          if (s?.user) location.replace("/workspace");
        })
        .catch(() => setError("Cannot reach the server. Please reload."));
    }
    handleLink();
    window.addEventListener("hashchange", handleLink);
    return () => window.removeEventListener("hashchange", handleLink);
  }, []);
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
      if (mode === "signup") {
        await request(base + "sign-up/email", {
          ...data,
          callbackURL: location.origin + "/account?verified=1",
        });
        switchMode(
          "login",
          "Check your inbox for a verification link before signing in.",
        );
      } else if (mode === "forgot") {
        await request(base + "request-password-reset", {
          email: data.email,
          redirectTo: location.origin + "/account",
        });
        switchMode(
          "login",
          "If an account exists, check your inbox for a reset link.",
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
          data,
        );
        if (result.twoFactorRedirect) switchMode("totp");
        else location.replace("/workspace");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const second = mode === "totp" || mode === "backup";
  if (!ready) return <main>Loading…</main>;
  return (
    <main className="identity wrap">
      <section className="auth-card">
        <div className="seascape">
          <a href="/" className="flex gap-2 items-center font-bold text-xl">
            <Navigation fill="white" size={22} /> GrowthPilot
          </a>
          <div className="tagline">
            One team.
            <br />
            Distinct brands.
          </div>
          <p>
            Give each client a private workspace and choose who can access it.
          </p>
        </div>
        <div className="entry">
          <div className="flex items-center gap-2 text-teal-800 text-sm font-semibold">
            <ShieldCheck size={18} /> Account access
          </div>
          <h1 className="text-3xl tracking-tight font-bold mt-3 mb-5">
            {titles[mode]}
          </h1>
          {message && (
            <p role="status" className="notice">
              {message}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <form method="post" key={mode} onSubmit={submit}>
            {mode === "signup" && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                />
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
                {mode === "totp" ? "Authenticator code" : "Recovery code"}
                <input name="code" autoComplete="one-time-code" required />
              </label>
            ) : (
              mode !== "forgot" && (
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    required
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    placeholder="At least 12 characters"
                  />
                </label>
              )
            )}
            {mode === "login" && (
              <button
                type="button"
                className="link self-end"
                onClick={() => switchMode("forgot")}
              >
                Forgot password?
              </button>
            )}
            <Button disabled={busy}>
              {busy ? "Working…" : buttons[mode]} <ArrowRight size={16} />
            </Button>
          </form>
          {(mode === "login" || mode === "signup") && google !== undefined && (
            <>
              <div className="flex items-center gap-3 my-4 text-xs text-slate-600">
                <hr className="grow border-slate-200" />
                or
                <hr className="grow border-slate-200" />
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
                <details className="border border-slate-200 p-3 rounded-lg">
                  <summary>Set up Google sign-in</summary>
                  <p className="mt-2">
                    {setup.message} Save the web client settings in the project
                    .env and refresh this page after the API restarts.
                  </p>
                  <p className="mt-2">Redirect URI</p>
                  <code className="text-xs">{setup.callback}</code>
                </details>
              )}
            </>
          )}
          {challenge && mode === "backup" ? (
            <button className="link mt-5" onClick={() => switchMode("totp")}>
              Use an authenticator code
            </button>
          ) : (
            <button
              className="link mt-5"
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
              className="link block mt-3"
              onClick={async () => {
                await request("/api/auth/sign-out", {});
                location.replace("/account");
              }}
            >
              Cancel and sign out
            </button>
          )}
          <a
            className="mail"
            target="_blank"
            rel="noreferrer"
            href="http://127.0.0.1:58025"
          >
            <Mail size={16} /> Local test inbox · Mailpit
          </a>
        </div>
      </section>
    </main>
  );
}
