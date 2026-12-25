"use client";
import { useEffect, useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  plans,
  usd,
  type View,
  type Action,
} from "../../../../../packages/contracts/billing";
import { request } from "../../request";
import "../plan/styles.css";
import "./styles.css";
const date = (n: number) => new Date(n).toISOString().slice(0, 10);
export function BillingScreen({ id }: { id: string }) {
  const path = "/v1/workspaces/" + id + "/billing";
  const [v, set] = useState<View & { sandbox: boolean }>(),
    [message, notify] = useState(""),
    [support, show] = useState(""),
    [busy, wait] = useState(false),
    [delay, hold] = useState(false);
  useEffect(() => {
    let mounted = true;
    request<View & { sandbox: boolean }>(path)
      .then((r) => {
        if (mounted) set(r);
      })
      .catch((e) => notify(e.message));
    return () => {
      mounted = false;
    };
  }, [path]);
  if (!v)
    return (
      <main className="planner">
        <a href="/workspace">Workspace</a>
        <h1>Billing &amp; usage</h1>
        <p role="status">{message || "Loading billing..."}</p>
      </main>
    );
  const { state: s, used, readonly, checkout, sandbox } = v;
  const limit = plans[s.plan].credits;
  async function act(action: Action["action"], extra: Partial<Action> = {}) {
    wait(true);
    notify("");
    show("");
    try {
      const result = await request<{ result?: string }>(path, {
        action,
        sequence: s.sequence,
        delay,
        ...extra,
      });
      if (action === "support") show(JSON.stringify(result, null, 2));
      else
        notify(
          result.result === "applied"
            ? "Sandbox event applied."
            : (result.result ?? "Updated."),
        );
      hold(false);
      set(await request<View & { sandbox: boolean }>(path));
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="planner billing">
      <a href="/workspace">Back to workspace</a>
      <p className="tag">
        {sandbox
          ? "Local sandbox / No real payments"
          : "Billing preview / Checkout disabled"}
      </p>
      <h1>Billing &amp; usage</h1>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <fieldset disabled={busy}>
        <div className="layout">
          <div>
            <section className="box">
              <p className="tag">Current plan</p>
              <h2>
                {s.plan.toUpperCase()} / {readonly ? "Read only" : s.status}
              </h2>
              <p>
                {readonly
                  ? "Access ended"
                  : s.status === "cancelled"
                    ? "Access ends"
                    : s.status === "grace"
                      ? "Grace ends"
                      : "Period ends"}{" "}
                {date(s.end)} UTC
              </p>
              {s.next && <p>Next cycle: {s.next.toUpperCase()}</p>}
              <progress
                aria-label="Generation credits"
                value={used}
                max={limit}
              />
              <p>
                <strong>
                  {used} of {limit} credits used
                </strong>
              </p>
              <p>
                One credit per plan compilation, week regeneration or generated
                Studio item. Editing is free.
              </p>
              {used >= limit * 0.8 && (
                <p role="alert">
                  Usage alert: approaching or at the credit limit.
                </p>
              )}
              <p>
                Estimated generation cost {usd(v.cost)} at $0.25 per credit
                (simulation).
              </p>
              {plans[s.plan].price > 0 &&
                v.cost >= plans[s.plan].price * 0.1 && (
                  <p role="alert">Estimated costs reached the 10% threshold.</p>
                )}
            </section>
            <section className="box">
              <h2>Invoices &amp; credits</h2>
              {!v.invoices.length && <p>No payments recorded.</p>}
              {v.invoices.map((i) => (
                <div className="billrow" key={i.number}>
                  <strong>
                    {i.number} / {usd(i.amount)}
                  </strong>
                  <p>
                    {date(i.at)} &middot; {i.description}
                  </p>
                  <a
                    href={
                      "data:text/plain;charset=utf-8," +
                      encodeURIComponent(
                        [
                          "Sandbox invoice",
                          i.number,
                          date(i.at),
                          i.description,
                          usd(i.amount),
                        ].join("\n"),
                      )
                    }
                    download={i.number + ".txt"}
                  >
                    Download {i.number}
                  </a>
                </div>
              ))}
            </section>
            <section className="box">
              <h2>Workspace data</h2>
              <p>
                Export billing records, campaigns, Studio content, reviews and
                facts as JSON.
              </p>
              <a href={path + "/export"} download>
                Export workspace
              </a>
              <details>
                <summary>Request deletion</summary>
                {v.deletion ? (
                  <p>Deletion requested {v.deletion.slice(0, 10)}</p>
                ) : (
                  <>
                    <p>
                      Record a request for review. No data will be erased now.
                    </p>
                    <Button variant="outline" onClick={() => act("delete")}>
                      Confirm deletion request
                    </Button>
                  </>
                )}
              </details>
            </section>
          </div>
          <div>
            <section className="box">
              <h2>Plans</h2>
              <p>
                14-day trial with 12 credits. Paid plans use 30-day sandbox
                cycles.
              </p>
              {(["solo", "agency"] as const).map((plan) => (
                <div className="week" key={plan}>
                  <h3>
                    {plan === "solo" ? "Solo" : "Agency"} &middot;{" "}
                    {usd(plans[plan].price)} USD
                  </h3>
                  <p>{plans[plan].credits} credits per cycle</p>
                  {sandbox &&
                    (readonly ||
                      s.plan === "trial" ||
                      (s.plan === "solo" &&
                        plan === "agency" &&
                        s.status === "active")) && (
                      <Button onClick={() => act("checkout", { plan })}>
                        Preview {plan}
                      </Button>
                    )}
                  {sandbox &&
                    !readonly &&
                    s.status === "active" &&
                    s.plan === "agency" &&
                    plan === "solo" &&
                    !s.next && (
                      <Button
                        variant="outline"
                        onClick={() => act("downgrade")}
                      >
                        Downgrade next cycle
                      </Button>
                    )}
                </div>
              ))}
              {checkout && sandbox && (
                <section className="checkout">
                  <h3>Sandbox checkout</h3>
                  <p>
                    {checkout.plan.toUpperCase()} / Due now{" "}
                    {usd(checkout.amount)}
                  </p>
                  <p>
                    {!readonly && s.plan === "solo"
                      ? "Prorated upgrade. Current usage carries over."
                      : "Starts a new cycle."}{" "}
                    Quote valid for ten minutes.
                  </p>
                  <Button
                    onClick={() => act("confirm", { checkout: checkout.id })}
                  >
                    Confirm sandbox checkout
                  </Button>
                </section>
              )}
              {sandbox &&
                !readonly &&
                ["active", "grace"].includes(s.status) && (
                  <div className="tools">
                    <Button variant="outline" onClick={() => act("cancel")}>
                      Cancel at term end
                    </Button>
                  </div>
                )}
            </section>
            {sandbox && (
              <section className="box">
                <h2>Sandbox controls</h2>
                <p>
                  Advance this workspace only. These actions never charge a
                  card.
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={delay}
                    onChange={(e) => hold(e.target.checked)}
                  />{" "}
                  Delay next billing event
                </label>
                <div className="tools">
                  {["active", "grace"].includes(s.status) && (
                    <Button onClick={() => act("renew")}>
                      Simulate renewal
                    </Button>
                  )}
                  {s.status === "active" && (
                    <Button variant="outline" onClick={() => act("fail")}>
                      Fail renewal
                    </Button>
                  )}
                  {!readonly &&
                    ["trial", "cancelled", "grace"].includes(s.status) && (
                      <Button onClick={() => act("expire")}>
                        Advance to term end
                      </Button>
                    )}
                  {s.plan !== "trial" && s.status !== "refunded" && (
                    <Button variant="outline" onClick={() => act("refund")}>
                      Refund last payment
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => act("reconcile")}>
                    Reconcile
                  </Button>
                </div>
                <details>
                  <summary>Webhook inbox ({v.events.length})</summary>
                  {v.events.map((e) => (
                    <div key={e.id} className="billrow">
                      <p>
                        #{e.sequence} {e.action} / {e.outcome}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => act("replay", { event: e.id })}
                      >
                        Replay event {e.sequence}
                      </Button>
                    </div>
                  ))}
                </details>
              </section>
            )}
            <section className="box">
              <h2>Owner support</h2>
              <p>Access is audited. Identifiers are redacted.</p>
              <Button variant="outline" onClick={() => act("support")}>
                Open diagnostics
              </Button>
              {support && <pre>{support}</pre>}
            </section>
          </div>
        </div>
      </fieldset>
    </main>
  );
}
