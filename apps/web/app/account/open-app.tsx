"use client";
import { useState } from "react";
import { Button } from "../../../../packages/ui/components/button";
import { Message } from "../message";
import { request } from "../request";
// The phone app opened this page. Nothing reaches it before a tap here.
export function OpenApp({
  challenge,
  email,
}: {
  challenge: string;
  email: string;
}) {
  const [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [error, setError] = useState("");
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Message title="Continue in the app">
      <p>
        Sign in to the GrowthPilot app as <b>{email}</b>. Continue only if you
        started this in the app.
      </p>
      {sent && <p role="status">You can return to the app now.</p>}
      {error && (
        <p role="alert" className="banner bad">
          {error}
        </p>
      )}
      <Button
        disabled={busy}
        onClick={() =>
          run(async () => {
            const { url } = await request<{ url: string }>(
              "/v1/sessions/handoff",
              { challenge },
            );
            setSent(true);
            location.assign(url);
          })
        }
      >
        Open the app
      </Button>
      <button
        className="link text-sm"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await request("/api/auth/sign-out", {});
            location.replace("/account?app=" + challenge);
          })
        }
      >
        Use another account
      </button>
    </Message>
  );
}
