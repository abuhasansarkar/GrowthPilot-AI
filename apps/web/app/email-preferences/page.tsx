"use client";
import { useEffect, useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import { choice } from "../../../../packages/contracts/followups";
import { request } from "../request";
export default function Preferences() {
  const [input, set] = useState<ReturnType<typeof choice.parse>>(),
    [busy, wait] = useState(false),
    [done, finish] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const readLink = () => {
      finish(false);
      fail("");
      wait(false);
      set(undefined);
      const value = choice.safeParse(
        Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
      );
      if (value.success) set(value.data);
      else fail("Open the full link from your email.");
    };
    readLink();
    addEventListener("hashchange", readLink);
    return () => removeEventListener("hashchange", readLink);
  }, []);
  const stop = input?.action === "unsubscribe";
  return (
    <main className="page grid min-h-svh place-items-center">
      <section className="card stack max-w-lg">
        <MailCheck size={32} aria-hidden />
        <small>GrowthPilot · Local email preferences</small>
        <h1>
          {done
            ? stop
              ? "Unsubscribed"
              : "Email confirmed"
            : stop
              ? "Stop quote emails?"
              : "Confirm quote emails"}
        </h1>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        {input && !done && (
          <>
            <p>
              {stop
                ? "This stops future quote emails from this business."
                : "Confirm that you want to receive follow-up emails about your quote. You can unsubscribe from any message."}
            </p>
            <Button
              disabled={busy}
              onClick={async () => {
                const link = location.hash;
                wait(true);
                fail("");
                try {
                  await request("/v1/email-choice", input);
                  if (location.hash !== link) return;
                  finish(true);
                  history.replaceState(null, "", location.pathname);
                } catch (e) {
                  if (location.hash === link) fail((e as Error).message);
                } finally {
                  wait(false);
                }
              }}
            >
              {stop ? "Unsubscribe" : "Confirm email"}
            </Button>
          </>
        )}
        {done && (
          <p role="status">
            {stop
              ? "No more follow-ups will be scheduled for this address."
              : "Thank you. Your email preferences have been saved."}
          </p>
        )}
      </section>
    </main>
  );
}
