"use client";
import { useEffect, useState } from "react";
import { Check, Download } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  plans,
  trialDays,
  noPlan,
  usd,
  eraseDays,
  type View,
  type Action,
} from "../../../../../packages/contracts/billing";
import { request } from "../../request";
import { useShell } from "../shell";
import { Loading, PageHead, Pill, stateName, when } from "../ui";
type Bill = View & {
  sandbox: boolean;
  // Customers pay on the page of the payment service.
  online: boolean;
  partner: string;
  // Only test cards work.
  test: boolean;
  automationExport: boolean;
  contact: string;
};
const title = (plan: string) => plan[0]!.toUpperCase() + plan.slice(1);
// The simulator names a payment by its plan and action.
const invoiceName = (text: string) =>
  title(text.replace(/ confirm$/, " plan").replace(/ renew$/, " renewal"));
export function BillingScreen({ id }: { id: string }) {
  const path = "/v1/workspaces/" + id + "/billing";
  const [v, set] = useState<Bill>(),
    [message, notify] = useState(""),
    [failed, fail] = useState(false),
    [support, show] = useState(""),
    [busy, wait] = useState(false),
    [delay, hold] = useState(false),
    [today, payToday] = useState(false);
  const [returned, back] = useState(false);
  const timeZone = useShell().current?.timezone ?? "UTC";
  // The day where the business is, like on every other page.
  const date = (n: number) =>
    new Date(n).toLocaleDateString("en-CA", { timeZone });
  useEffect(() => {
    let mounted = true;
    const load = () =>
      request<Bill>(path)
        .then((r) => {
          if (mounted) set(r);
          return r.subscribed;
        })
        .catch((e) => {
          notify(e.message);
          return false;
        });
    void load();
    if (new URLSearchParams(location.search).get("paid") !== "1")
      return () => {
        mounted = false;
      };
    back(true);
    // The signed confirmation can arrive a little later than the customer.
    let left = 24;
    const timer = setInterval(async () => {
      if (--left <= 0 || (await load())) clearInterval(timer);
    }, 5000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [path]);
  if (!v)
    return (
      <main className="page">
        <PageHead title="Billing and usage" />
        {message ? (
          <p role="alert" className="banner bad">
            {message}
          </p>
        ) : (
          <Loading rows={2} />
        )}
      </main>
    );
  const { state: s, used, readonly, checkout, sandbox, contact } = v;
  const limit = plans[s.plan].credits;
  async function act(action: Action["action"], extra: Partial<Action> = {}) {
    wait(true);
    notify("");
    fail(false);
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
      set(await request<Bill>(path));
    } catch (e) {
      fail(true);
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function leave(to: "checkout" | "portal", body: object = {}) {
    wait(true);
    notify("");
    fail(false);
    try {
      const { url } = await request<{ url: string }>(path + "/" + to, body);
      location.assign(url);
    } catch (e) {
      const message = (e as Error).message;
      // The payment service may know something newer than this page.
      set(await request<Bill>(path).catch(() => v));
      fail(true);
      notify(message);
      wait(false);
    }
  }
  async function start() {
    wait(true);
    notify("");
    fail(false);
    try {
      await request(path + "/start", {});
      set(await request<Bill>(path));
      notify("The plan has started.");
      wait(false);
    } catch (e) {
      fail(true);
      notify((e as Error).message);
      wait(false);
    }
  }
  const unstarted = noPlan(s);
  // The trial goes on until its end, also with a chosen plan.
  const free = v.online && s.status === "trial" && !readonly,
    chosen = free && v.subscribed && s.next && s.next !== "trial" && s.next,
    // A cancelled plan is renewed there, until it has ended.
    open = v.online && !v.subscribed && (readonly || !v.linked);
  return (
    <main className="page">
      <PageHead title="Billing and usage">
        {sandbox
          ? "This is a local sandbox. Nothing here charges a real card."
          : v.online
            ? "You pay on the secure page of our payment partner " +
              v.partner +
              ". No card is stored here."
            : "Plans are billed by invoice. No card is stored here."}
      </PageHead>
      {v.test && (
        <p className="banner warn">
          Test mode. Only the test cards of {v.partner} work and no money moves.
        </p>
      )}
      {v.online && s.status === "grace" && (
        <p className="banner bad" role="alert">
          The last payment did not go through. Update the card under Manage
          subscription before {when(date(s.end))} to keep the plan.
        </p>
      )}
      {returned && !v.subscribed && (
        <p className="banner pinned" role="status">
          Waiting for the payment to be confirmed. The plan starts here by
          itself, usually within a minute.
        </p>
      )}
      {message && (
        <p
          className={"banner pinned" + (failed ? " bad" : "")}
          role={failed ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      <fieldset disabled={busy} className="stack gap-[18px]!">
        <div className="cols halves">
          <section className="card stack" aria-label="Current plan">
            <div className="row between">
              <h2 className="text-xl!">
                {unstarted ? "No plan yet" : title(s.plan) + " plan"}
              </h2>
              <Pill
                state={readonly ? undefined : s.status}
                tone={readonly ? "bad" : undefined}
              >
                {readonly ? "Read only" : stateName(s.status)}
              </Pill>
            </div>
            {unstarted && (
              <p>
                Choose a plan to start working here. Your account has already
                used its free trial in another workspace.
              </p>
            )}
            <p hidden={unstarted}>
              {readonly
                ? "Access ended"
                : s.status === "cancelled"
                  ? "Access ends"
                  : s.status === "grace"
                    ? "Grace ends"
                    : free
                      ? "Trial ends"
                      : "Period ends"}{" "}
              {when(date(s.end))}
            </p>
            {chosen ? (
              <p>
                {title(chosen)} starts then for {usd(plans[chosen].price)} each
                month. Cancel before that day and you pay nothing.
              </p>
            ) : (
              s.next && <p>Next cycle: {title(s.next)}</p>
            )}
            {free && v.linked && !v.subscribed && (
              <p>You cancelled the plan, so no payment follows.</p>
            )}
            {v.online && !readonly && s.status === "cancelled" && (
              <p>
                You cancelled the plan. Renew it under Manage subscription
                before that day to keep it.
              </p>
            )}
            <div hidden={unstarted}>
              <p className="mb-2">
                <strong>
                  {used} of {limit} credits used
                </strong>
              </p>
              <div
                className="meter"
                role="meter"
                aria-label="Generation credits"
                aria-valuenow={Math.min(used, limit)}
                aria-valuemin={0}
                aria-valuemax={limit}
              >
                <i
                  style={{ width: Math.min(100, (used / limit) * 100) + "%" }}
                />
              </div>
            </div>
            {used >= limit * 0.8 && (
              <p role="alert" className="banner warn">
                Usage alert: approaching or at the credit limit.
              </p>
            )}
            <p className="hint">
              One credit covers a plan compilation, a week regeneration or a
              generated Studio item. Editing is free.
              {sandbox &&
                " Estimated generation cost " +
                  usd(v.cost) +
                  " at $0.25 per credit (simulation)."}
            </p>
            {sandbox &&
              plans[s.plan].price > 0 &&
              v.cost >= plans[s.plan].price * 0.1 && (
                <p role="alert" className="banner warn">
                  Estimated costs reached the 10% threshold.
                </p>
              )}
            {v.online && v.linked && (
              <div className="row">
                {chosen && (
                  <Button onClick={start}>
                    Pay {usd(plans[chosen].price)} and start {chosen} today
                  </Button>
                )}
                <Button variant="outline" onClick={() => leave("portal")}>
                  Manage subscription
                </Button>
              </div>
            )}
            {sandbox && !readonly && ["active", "grace"].includes(s.status) && (
              <Button
                variant="danger"
                className="justify-self-start"
                onClick={() => act("cancel")}
              >
                Cancel at term end
              </Button>
            )}
          </section>
          <section className="card stack">
            <h2>Plans</h2>
            <p>
              Each account gets one {trialDays}-day trial with{" "}
              {plans.trial.credits} credits for one workspace. With a paid plan
              you can add more workspaces, each with its own plan. Paid plans
              run for{" "}
              {sandbox
                ? "30-day sandbox cycles"
                : v.online
                  ? "one month and renew until you cancel"
                  : "the period on the invoice"}
              .
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["solo", "agency"] as const).map((plan) => (
                <div className="inset stack tight" key={plan}>
                  <h3>{title(plan)}</h3>
                  <span className="price my-0!">
                    {usd(plans[plan].price)}{" "}
                    <small className="block">
                      {v.online ? "USD each month" : "USD per cycle"}
                    </small>
                  </span>
                  <p className="flex items-center gap-1.5">
                    <Check size={15} aria-hidden />
                    {plans[plan].credits} credits{" "}
                    {v.online ? "each month" : "per cycle"}
                  </p>
                  {s.plan === plan && !readonly && (
                    <span>
                      <Pill tone="good">Your plan</Pill>
                    </span>
                  )}
                  {sandbox &&
                    (readonly ||
                      s.plan === "trial" ||
                      (s.plan === "solo" &&
                        plan === "agency" &&
                        s.status === "active")) && (
                      <Button
                        variant={checkout ? "outline" : "default"}
                        onClick={() => act("checkout", { plan })}
                      >
                        Preview {plan}
                      </Button>
                    )}
                  {open && (
                    <Button
                      onClick={() =>
                        leave("checkout", { plan, ...(today && { today }) })
                      }
                    >
                      Choose {plan}
                    </Button>
                  )}
                  {!sandbox && !v.online && contact && (
                    <a
                      className="btn-link"
                      href={
                        "mailto:" +
                        contact +
                        "?subject=" +
                        encodeURIComponent(title(plan) + " plan") +
                        "&body=" +
                        encodeURIComponent("Workspace: " + id)
                      }
                    >
                      {s.plan === plan ? "Ask to renew" : "Ask for " + plan}
                    </a>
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
            </div>
            {open && free && v.partner === "Stripe" && (
              <div className="stack tight">
                <p>
                  {today
                    ? "You pay today and the credits of the plan start today."
                    : "Your trial stays free until " +
                      when(date(s.end)) +
                      ". The first payment is taken after it, and you can cancel before."}
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={today}
                    onChange={(e) => payToday(e.target.checked)}
                  />
                  Skip the trial and start today
                </label>
              </div>
            )}
            {!sandbox && (
              <p className="hint">
                {v.online
                  ? "Change or cancel at any time under Manage subscription." +
                    (v.partner === "Polar"
                      ? " Taxes are added on the payment page."
                      : "")
                  : contact
                    ? "Write to us, pay the invoice and the plan starts."
                    : "Ask the company that gave you access to change the plan."}
              </p>
            )}
            {checkout && sandbox && (
              <section
                className="stack tight rounded-xl border border-[#a5d5bd] bg-[#edf7f1] p-4"
                aria-label="Sandbox checkout"
              >
                <h3>
                  {title(checkout.plan)}, {usd(checkout.amount)} due now
                </h3>
                <p>
                  {!readonly && s.plan === "solo"
                    ? "Prorated upgrade. Current usage carries over."
                    : "Starts a new cycle."}{" "}
                  Quote valid for ten minutes.
                </p>
                <Button
                  className="justify-self-start"
                  onClick={() => act("confirm", { checkout: checkout.id })}
                >
                  Confirm sandbox checkout
                </Button>
              </section>
            )}
          </section>
        </div>
        <div className="cols halves">
          <section className="card stack">
            <h2>Invoices and credits</h2>
            {!v.invoices.length && <p>No payments recorded.</p>}
            {v.online && v.linked && !!v.invoices.length && (
              <p className="hint">
                Invoices for your bookkeeping are under Manage subscription.
              </p>
            )}
            {!!v.invoices.length && (
              <div className="divided">
                {v.invoices.map((i) => (
                  <div className="row between" key={i.number}>
                    <div className="min-w-0">
                      <strong className="block text-sm">
                        {usd(i.amount)}, {invoiceName(i.description)}
                      </strong>
                      <small className="meta">
                        {i.number}, {when(date(i.at))}
                      </small>
                    </div>
                    <a
                      className="link text-sm"
                      aria-label={"Download " + i.number}
                      href={
                        "data:text/plain;charset=utf-8," +
                        encodeURIComponent(
                          [
                            sandbox ? "Sandbox invoice" : "Payment record",
                            i.number,
                            date(i.at),
                            i.description,
                            usd(i.amount),
                          ].join("\n"),
                        )
                      }
                      download={i.number + ".txt"}
                    >
                      Download
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card stack">
            <h2>Workspace data</h2>
            <p>
              Export billing records, campaigns, Studio content, reviews and
              facts as JSON.
            </p>
            <a
              className="btn-link justify-self-start"
              href={path + "/export"}
              download
            >
              <Download size={16} aria-hidden />
              Export workspace
            </a>
            <details className="more">
              <summary>Download sales and strategy data</summary>
              <div className="stack">
                <p>
                  Includes monthly results, customers, sales, receipts,
                  workflows, goals, tests, decisions, tasks, ad costs and client
                  reports. The file holds customer names and addresses, so store
                  it securely. Logos and report links are left out.
                </p>
                <a
                  className="btn-link justify-self-start"
                  href={path + "/growth-export"}
                  download
                >
                  <Download size={16} aria-hidden />
                  Export sales and strategy data
                </a>
              </div>
            </details>
            {v.automationExport && (
              <details className="more">
                <summary>Download automation data</summary>
                <div className="stack">
                  <p>
                    Includes rules, email sequences, confirmed contacts who have
                    not withdrawn, CRM delivery status, weekly reports and inbox
                    messages. Store this private file securely. Pilot notes and
                    connection credentials are excluded.
                  </p>
                  <a
                    className="btn-link justify-self-start"
                    href={path + "/automation-export"}
                    download
                  >
                    <Download size={16} aria-hidden />
                    Export automation data
                  </a>
                </div>
              </details>
            )}
            <details className="more">
              <summary>Request deletion</summary>
              {v.deletion ? (
                <div className="stack">
                  <p>
                    Deletion requested {when(v.deletion.slice(0, 10))}.{" "}
                    {v.erases
                      ? "Everything in this workspace is erased after " +
                        when(v.erases.slice(0, 10)) +
                        "."
                      : "This older request has no date. Withdraw it and ask again to delete the workspace."}
                  </p>
                  <Button
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => act("keep")}
                  >
                    Withdraw request
                  </Button>
                </div>
              ) : (
                <div className="stack">
                  <p>
                    Publishing stops now. After {eraseDays} days the workspace,
                    its content and its connections are erased for good. Until
                    then you can withdraw the request. Export your data first.
                  </p>
                  <Button
                    variant="danger"
                    className="justify-self-start"
                    onClick={() => act("delete")}
                  >
                    Confirm deletion request
                  </Button>
                </div>
              )}
            </details>
          </section>
        </div>
        <div className="cols halves">
          {sandbox && (
            <section className="card stack">
              <h2>Sandbox controls</h2>
              <p>
                For testing only. Move this workspace through its billing cycle.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={delay}
                  onChange={(e) => hold(e.target.checked)}
                />
                Delay next billing event
              </label>
              <div className="row">
                {["active", "grace"].includes(s.status) && (
                  <Button variant="outline" onClick={() => act("renew")}>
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
                    <Button variant="outline" onClick={() => act("expire")}>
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
              <details className="more">
                <summary>Webhook inbox ({v.events.length})</summary>
                <div className="divided">
                  {v.events.map((e) => (
                    <div key={e.id} className="row between">
                      <p>
                        {e.sequence}. {stateName(e.action)}{" "}
                        <span className="pill">{e.outcome}</span>
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => act("replay", { event: e.id })}
                      >
                        Replay event {e.sequence}
                      </Button>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          )}
          {sandbox ? (
            <section className="card stack">
              <h2>Owner support</h2>
              <p>Access is audited. Identifiers are redacted.</p>
              <Button
                variant="outline"
                className="justify-self-start"
                onClick={() => act("support")}
              >
                Open diagnostics
              </Button>
              {support && (
                <pre className="code whitespace-pre-wrap">{support}</pre>
              )}
            </section>
          ) : (
            contact && (
              <section className="card stack">
                <h2>Questions about a payment?</h2>
                <p>
                  Write to us and we look at it. Your workspace is named in the
                  email.
                </p>
                <a
                  className="btn-link justify-self-start"
                  href={
                    "mailto:" +
                    contact +
                    "?subject=Payment&body=" +
                    encodeURIComponent("Workspace: " + id)
                  }
                >
                  {contact}
                </a>
              </section>
            )
          )}
        </div>
      </fieldset>
    </main>
  );
}
