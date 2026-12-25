"use client";
import { useState } from "react";
import { Button } from "../../../../packages/ui/components/button";
import { request } from "../request";
export function Security({ mfa, google }: { mfa: boolean; google: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; codes: string[] }>(),
    [info, setInfo] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <h2>Account security</h2>
      <p className="my-3">
        {mfa
          ? "Two-step verification is on."
          : "Owners need an authenticator app before creating or receiving a workspace."}
      </p>
      {!mfa && (
        <form
          method="post"
          key={setup ? "code" : "password"}
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            const data = Object.fromEntries(new FormData(event.currentTarget));
            try {
              if (!setup) {
                const r = await request<{
                  totpURI: string;
                  backupCodes: string[];
                }>("/api/auth/two-factor/enable", data);
                setSetup({
                  secret: new URL(r.totpURI).searchParams.get("secret")!,
                  codes: r.backupCodes,
                });
              } else {
                await request("/api/auth/two-factor/verify-totp", data);
                location.reload();
              }
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {setup ? (
            <>
              <p>
                Add this setup key to your authenticator app as a time-based
                account.
              </p>
              <code data-testid="setup-key">{setup.secret}</code>
              <details>
                <summary>Save your recovery codes now</summary>
                <code>{setup.codes.join(" ")}</code>
              </details>
              <label>
                Authenticator code
                <input
                  required
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                />
              </label>
            </>
          ) : google ? (
            <p>
              Signed in with Google. Set up an authenticator to protect your
              workspace.
            </p>
          ) : (
            <label>
              Current password
              <input
                type="password"
                required
                name="password"
                autoComplete="current-password"
              />
            </label>
          )}
          <Button disabled={busy}>
            {setup ? "Confirm setup" : "Set up MFA"}
          </Button>
        </form>
      )}
      <Button
        variant="outline"
        className="mt-4"
        onClick={async () => {
          try {
            await request("/api/auth/revoke-other-sessions", {});
            setInfo("Other sessions revoked.");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Sign out other sessions
      </Button>
      {info && <p role="status">{info}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
