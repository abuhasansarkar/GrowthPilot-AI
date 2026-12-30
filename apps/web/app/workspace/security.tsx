"use client";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import { request } from "../request";
import { Pill } from "./ui";
export function Security({ mfa, google }: { mfa: boolean; google: boolean }) {
  const [setup, setSetup] = useState<{
      uri: string;
      secret: string;
      codes: string[];
    }>(),
    [info, setInfo] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section id="security" className="card stack" tabIndex={-1}>
      <h2>
        <ShieldCheck aria-hidden />
        Account security
        <Pill tone={mfa ? "good" : "warn"}>{mfa ? "2FA on" : "2FA off"}</Pill>
      </h2>
      <p>
        {mfa
          ? "Two-step verification is on."
          : "Add two-factor authentication (2FA) to protect your sign-in. Workspace owners need it after the first seven days."}
      </p>
      {!mfa && (
        <form
          method="post"
          className="stack"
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
                  uri: r.totpURI,
                  secret: new URL(r.totpURI).searchParams.get("secret")!,
                  codes: r.backupCodes,
                });
              } else {
                await request("/api/auth/two-factor/verify-totp", data);
                setSetup(undefined);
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
                Scan this QR code in your authenticator app, then enter the
                six-digit code.
              </p>
              <QRCodeSVG
                value={setup.uri}
                size={240}
                marginSize={4}
                level="M"
                role="img"
                aria-label="Authenticator setup QR code"
                className="mx-auto h-auto max-w-full"
              />
              <details>
                <summary>Enter setup key manually</summary>
                <code className="code mt-2" data-testid="setup-key">
                  {setup.secret}
                </code>
              </details>
              <p>Save your recovery codes privately before confirming.</p>
              <details>
                <summary>Save your recovery codes now</summary>
                <code className="code mt-2">{setup.codes.join(" ")}</code>
              </details>
              <label>
                Authenticator code
                <input
                  required
                  name="code"
                  maxLength={6}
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
          <div className="row">
            <Button disabled={busy}>
              {setup ? "Confirm setup" : "Set up 2FA"}
            </Button>
            {setup && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setSetup(undefined);
                  setError("");
                }}
              >
                Close setup
              </Button>
            )}
          </div>
        </form>
      )}
      <div className="more stack tight">
        <h3>Other devices</h3>
        <p>Lost a device or used a shared computer? End every other session.</p>
        <Button
          variant="outline"
          className="justify-self-start"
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
      </div>
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      {error && (
        <p role="alert" className="banner bad">
          {error}
        </p>
      )}
    </section>
  );
}
