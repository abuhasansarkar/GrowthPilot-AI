"use client";
import { useEffect, useRef, useState } from "react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import type { SiteEvent } from "../../../../../packages/contracts/insights";
import "../plan/styles.css";
type Lead = Extract<SiteEvent, { type: "form_success" }>;
// Stands in for the customer's website. Real sites send events from their server.
export function DemoSite({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/insights/demo";
  const store = "demo-visitor:" + wid;
  const [consent, choose] = useState<boolean>(),
    [address, show] = useState(""),
    [last, keep] = useState<Lead>(),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const click = useRef("");
  useEffect(() => {
    show(location.search);
    click.current = "click-" + crypto.randomUUID();
  }, []);
  function visitor() {
    let id = localStorage.getItem(store);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(store, id);
    }
    return id;
  }
  async function send(event: SiteEvent) {
    wait(true);
    notify("");
    inform("");
    try {
      return (await request<{ status: string }>(root, event)).status;
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function decide(allowed: boolean) {
    if (!allowed) localStorage.removeItem(store);
    const q = new URLSearchParams(address),
      get = (name: string) => q.get("utm_" + name) ?? "";
    const status = await send({
      type: "click",
      id: click.current,
      at: new Date().toISOString(),
      consent: allowed,
      ...(allowed ? { visitor: visitor() } : {}),
      ...(q.has("utm_content")
        ? {
            utm: {
              source: get("source"),
              medium: get("medium"),
              campaign: get("campaign"),
              content: get("content"),
            },
          }
        : {}),
    });
    if (status) choose(allowed);
  }
  async function submit() {
    const event: Lead = {
      type: "form_success",
      id: "form-" + crypto.randomUUID(),
      at: new Date().toISOString(),
      consent: !!consent,
      ...(consent ? { visitor: visitor() } : {}),
    };
    if (await send(event)) {
      keep(event);
      inform("Quote request received. One lead was sent.");
    }
  }
  return (
    <main className="planner">
      <a href={"/workspace/insights/" + wid}>Back to Insights</a>
      <p className="tag">Demo website</p>
      <h1>Request a quote</h1>
      <p>
        This page plays the part of a customer website. It is only for testing.
      </p>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      <section className="box">
        {consent === undefined ? (
          <>
            <h2>Measurement choice</h2>
            <p>
              May we link your visit to a quote request? A random ID is kept for
              about eight days.
            </p>
            <div className="tools">
              <Button disabled={busy} onClick={() => decide(true)}>
                Allow
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => decide(false)}
              >
                Decline
              </Button>
            </div>
          </>
        ) : (
          <>
            <p>
              Measurement {consent ? "allowed" : "declined"}.{" "}
              {address.includes("utm_content")
                ? "Opened from a tracked link."
                : "Opened without a tracked link."}
            </p>
            <form
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label>
                What do you need?
                <input required maxLength={100} />
              </label>
              <p>Your answer stays in this browser and is never sent.</p>
              <Button disabled={busy}>Send quote request</Button>
            </form>
            {last && (
              <p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    const status = await send(last);
                    if (status)
                      inform(
                        status === "duplicate"
                          ? "Same event ignored. Still one lead."
                          : "Event accepted.",
                      );
                  }}
                >
                  Send the same event again
                </Button>
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
