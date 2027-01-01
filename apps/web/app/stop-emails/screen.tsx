"use client";
import { useEffect, useState } from "react";
import { MailCheck, MailX } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import {
  stopLink,
  type StopLink,
} from "../../../../packages/contracts/mail-stop";
import { request } from "../request";
export function StopEmailsScreen() {
  const [link, set] = useState<StopLink>(),
    [state, go] = useState<"" | "busy" | "done">(""),
    [error, fail] = useState("");
  useEffect(() => {
    const read = () => {
      const value = stopLink.safeParse(
        Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
      );
      go("");
      set(value.data);
      fail(value.success ? "" : "Open the full link from your email.");
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const done = state === "done";
  const name = link?.kind === "news" ? "messages" : "weekly reports";
  return (
    <main className="page grid min-h-svh place-items-center">
      <section className="card stack max-w-lg">
        {done ? (
          <MailCheck size={32} aria-hidden />
        ) : (
          <MailX size={32} aria-hidden />
        )}
        <h1>{done ? "You are off the list" : "Stop these emails?"}</h1>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        {done ? (
          <p role="status">
            This business cannot send {name} to your address through GrowthPilot
            any more.
          </p>
        ) : (
          link && (
            <>
              <p>You will get no more {name} from this business.</p>
              <Button
                className="justify-self-start"
                disabled={state === "busy"}
                onClick={() => {
                  go("busy");
                  fail("");
                  void request("/v1/stop-emails", link).then(
                    () => {
                      go("done");
                      history.replaceState(null, "", location.pathname);
                    },
                    (e: Error) => {
                      go("");
                      fail(e.message);
                    },
                  );
                }}
              >
                {state === "busy" ? "Stopping…" : "Stop these emails"}
              </Button>
            </>
          )
        )}
      </section>
    </main>
  );
}
