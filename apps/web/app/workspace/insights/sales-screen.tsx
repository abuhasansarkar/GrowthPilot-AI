"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Download } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { wall } from "../../../../../packages/contracts/calendar";
import { dial } from "../../../../../packages/contracts/leads";
import {
  readNumber,
  period,
  segments,
  type Segment,
} from "../../../../../packages/contracts/outcomes";
import {
  batch,
  cohorts,
  command,
  current,
  needsReason,
  next,
  reasons,
  returnDays,
  summarize,
  totals,
  type Book,
  type Entry,
  type Sale,
  type Stage,
} from "../../../../../packages/contracts/sales";
import { request } from "../../request";
import { Loading, monthName, PageHead, readable, when } from "../ui";
import { useShell, useGuard } from "../shell";
import styles from "./performance.module.css";
import css from "./sales.module.css";
const money = (v: number) =>
  (v / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const field = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const warning = "Discard your unsaved sales changes?";
type Preview = {
  rows: Entry[];
  expires: number;
  signature: string;
  added: number;
};
const reference = {
  required: true,
  maxLength: 48,
  pattern: "[a-zA-Z0-9][a-zA-Z0-9_\\-]*",
  title:
    "Use letters, numbers, underscores and hyphens. Start with a letter or number.",
};
function download(data: Book) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  link.download = "sales-workspace.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function SalesScreen({ wid }: { wid: string }) {
  const { current: w, busy, error } = useShell();
  if (w?.id !== wid)
    return (
      <main className="page">
        <h1>Sales CRM</h1>
        {busy ? (
          <Loading />
        ) : (
          <p role="alert">{error || "Workspace unavailable"}</p>
        )}
      </main>
    );
  return (
    <Workspace wid={wid} today={wall(Date.now(), w.timezone).slice(0, 10)} />
  );
}
function Workspace({ wid, today }: { wid: string; today: string }) {
  const home = "/workspace/insights/" + wid,
    path = "/v1/workspaces/" + wid + "/sales";
  const [data, set] = useState<Book>(),
    [error, fail] = useState(""),
    [status, notify] = useState(""),
    [saving, wait] = useState(false),
    [dirty, mark] = useState(false);
  const [formVersion, reset] = useState(0);
  const [month, choose] = useState(today.slice(0, 7)),
    [segment, pick] = useState<Segment>("B2B"),
    [search, filter] = useState(""),
    [view, show] = useState("all"),
    [id, select] = useState(""),
    [mode, open] = useState(""),
    [deal, focus] = useState(""),
    [preview, review] = useState<Preview>();
  useGuard(dirty, warning);
  useEffect(() => {
    const ctrl = new AbortController();
    request<Book>(path, undefined, undefined, ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) set(d);
      })
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [path]);
  function change(panel = "", target = id, ref = deal) {
    if (saving || (dirty && !confirm(warning))) return false;
    mark(false);
    reset((v) => v + 1);
    open(panel);
    select(target);
    focus(ref);
    notify("");
    fail("");
    review(undefined);
    return true;
  }
  const back = (
    <Link href={home} className="link inline-flex items-center gap-1">
      <ArrowLeft size={15} aria-hidden />
      Insights
    </Link>
  );
  if (!data)
    return (
      <main className="page">
        <PageHead title="Sales CRM" over={back} />
        {error ? <p role="alert">{error}</p> : <Loading />}
      </main>
    );
  const business = segment === "B2B",
    noun = business ? "account" : "customer",
    sale = business ? "opportunity" : "order";
  const report = summarize(data, segment, month);
  const groups = cohorts(data, segment, today);
  const matches = report.customers.filter((c) => {
    const due = c.due && c.due <= today;
    return (
      (view === "all" ||
        (view === "due" && due) ||
        (view === "repeat" && c.paid > 1) ||
        (view === "blocked" && c.blocked)) &&
      [
        c.name,
        c.email,
        c.phone,
        c.decision,
        ...report.sales
          .filter((s) => s.customer === c.id)
          .map((s) => s.ref + " " + s.title),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  });
  const customer = report.customers.find((c) => c.id === id) ?? matches[0];
  const sales = report.sales.filter((s) => s.customer === customer?.id);
  const selected = sales.find((s) => s.ref === deal) ?? sales[0];
  const campaignName = (key: string) =>
    key
      ? readable(data.campaigns.find((c) => c.id === key)?.title ?? key)
      : "Unassigned";
  const openValue = report.sales.reduce(
    (n, s) =>
      n +
      (["New", "Qualified", "Proposal", "Pending"].includes(current(s).stage)
        ? s.value
        : 0),
    0,
  );
  const formMode = mode || (report.customers.length ? "" : "create");
  const dueCount = report.customers.filter(
    (c) => c.due && c.due <= today,
  ).length;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const f = new FormData(e.currentTarget),
      get = (k: string) => field(f, k);
    const ref = get("ref"),
      day = get("day"),
      stage = get("stage") as Stage;
    const profile = {
      name: get("name"),
      decision: get("decision"),
      email: get("email") || null,
      phone: get("phone") || null,
      due: get("due") || null,
      blocked:
        get("blocked") === "on" || !!(formMode === "edit" && customer?.blocked),
    };
    const version = { id: customer?.id, revision: customer?.revision };
    fail("");
    notify("");
    try {
      wait(true);
      if (formMode === "import" && !preview) {
        const file = f.get("file");
        if (!(file instanceof File) || file.size > 65536)
          throw Error("Choose a JSON file up to 64 KB.");
        let rows;
        try {
          rows = batch.parse(JSON.parse(await file.text()));
        } catch {
          throw Error(
            "Check the JSON format. Use 1–100 entries with positive integer USD cents.",
          );
        }
        const result = await request<Preview>(path + "/preview", rows);
        review(result);
        return;
      }
      const raw =
        formMode === "create"
          ? { action: "create", id: crypto.randomUUID(), segment, ...profile }
          : formMode === "edit"
            ? { action: "edit", ...version, ...profile }
            : formMode === "erase"
              ? { action: "erase", ...version }
              : formMode === "open"
                ? {
                    action: "open",
                    customer: customer?.id,
                    title: get("title"),
                    value: readNumber(get("value"), true),
                    day,
                    ref,
                    currency: "USD",
                    campaign: get("campaign") || null,
                  }
                : formMode === "advance"
                  ? {
                      action: "advance",
                      id: selected?.id,
                      revision: selected?.revision,
                      day,
                      stage,
                      reason: get("reason") || null,
                    }
                  : formMode === "import"
                    ? {
                        action: "import",
                        rows: preview?.rows,
                        signature: preview?.signature,
                        expires: preview?.expires,
                      }
                    : {
                        action: "record",
                        sale: selected?.ref,
                        kind: formMode,
                        day,
                        ref,
                        amount: readNumber(get("amount"), true),
                        currency: "USD",
                      };
      const checked = command.safeParse(raw);
      if (!checked.success && checked.error.issues[0]?.path[0] === "phone")
        throw Error("Check the phone number. Include the area code.");
      if (!checked.success)
        throw Error(
          "Check the " +
            checked.error.issues[0]?.path.join(" ") +
            " field. Use positive amounts with up to two decimal places.",
        );
      const input = checked.data;
      if (
        (input.action === "create" || input.action === "edit") &&
        input.blocked &&
        (input.action === "create" || !customer?.blocked) &&
        !confirm(
          "Stop reminders and unsubscribe any matching email in this workspace?",
        )
      )
        return;
      if (
        input.action === "record" &&
        !confirm(
          "Record " +
            money(input.amount) +
            " " +
            input.kind +
            " for " +
            input.sale +
            "? This entry cannot be edited.",
        )
      )
        return;
      const result = await request<{ id: string; added: number }>(path, input);
      mark(false);
      const refreshed = await request<Book>(path).catch(() => {
        throw Error("Saved. Reload Sales CRM to see your changes.");
      });
      set(refreshed);
      if (input.action === "create" || input.action === "edit") {
        select(result.id);
        focus("");
        filter("");
        show("all");
      }
      if (input.action === "open") focus(input.ref);
      if (input.action === "record") choose(input.day.slice(0, 7));
      open("");
      review(undefined);
      notify(
        input.action === "import"
          ? result.added +
              (result.added === 1
                ? " new entry recorded"
                : " new entries recorded")
          : result.added
            ? "Saved to Sales CRM"
            : "Already recorded. No duplicate added.",
      );
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  const dialog = formMode && (
    <form
      key={segment + formMode + formVersion}
      className="card stack"
      onChange={() => mark(true)}
      onSubmit={submit}
    >
      <fieldset disabled={saving} className="stack">
        <legend className="sr-only">Sales details</legend>
        {["create", "edit"].includes(formMode) ? (
          <>
            <h2>
              {formMode === "edit" ? "Edit" : "New"} {noun}
            </h2>
            <label>
              {business ? "Company name" : "Customer name"}
              <input
                required
                name="name"
                maxLength={100}
                defaultValue={formMode === "edit" ? customer?.name : ""}
              />
            </label>
            {business && (
              <label>
                Decision makers
                <input
                  required
                  name="decision"
                  maxLength={180}
                  defaultValue={formMode === "edit" ? customer?.decision : ""}
                />
              </label>
            )}
            <div className={styles.inputs}>
              <label>
                Contact email
                <input
                  type="email"
                  name="email"
                  readOnly={formMode === "edit" && !!customer?.email}
                  defaultValue={
                    formMode === "edit" ? (customer?.email ?? "") : ""
                  }
                />
              </label>
              <label>
                Phone
                <input
                  type="tel"
                  name="phone"
                  maxLength={40}
                  defaultValue={
                    formMode === "edit" ? (customer?.phone ?? "") : ""
                  }
                />
              </label>
              <label>
                Next review
                <input
                  name="due"
                  type="date"
                  disabled={formMode === "edit" && customer?.blocked}
                  defaultValue={
                    formMode === "edit" ? (customer?.due ?? "") : ""
                  }
                />
              </label>
            </div>
            <label className={css.check}>
              <input
                type="checkbox"
                name="blocked"
                disabled={formMode === "edit" && customer?.blocked}
                defaultChecked={formMode === "edit" && customer?.blocked}
              />
              Do not contact
            </label>
            <p className="hint">
              Email is optional and cannot be reassigned. Adding it does not
              grant consent. Opting out stops reminders and unsubscribes this
              address across the workspace.
            </p>
          </>
        ) : formMode === "erase" ? (
          <>
            <h2>Remove profile details?</h2>
            <p>
              Clear the name, decision makers, contact details, reminders and
              sale titles for {customer?.name}. Keep anonymous totals,
              references and stage history. This cannot be undone. Separate
              email subscriptions are managed in Follow-ups.
            </p>
          </>
        ) : formMode === "import" ? (
          <>
            <h2>Import transactions</h2>
            <p>
              Workspace-wide · Both markets. Upload a JSON array with up to 100
              entries. Use existing sale references and integer cents.
            </p>
            <code className={css.code}>
              {
                '[{"sale":"A1","ref":"P1","kind":"payment","amount":2500,"day":"2026-01-01","currency":"USD"}]'
              }
            </code>
            {!preview ? (
              <label>
                Transaction file
                <input
                  name="file"
                  required
                  type="file"
                  accept=".json,application/json"
                />
              </label>
            ) : (
              <>
                <p>
                  {preview.added} new · {preview.rows.length - preview.added}{" "}
                  already recorded or repeated. Review within five minutes.
                </p>
                <ul>
                  {preview.rows.map((row, i) => (
                    <li key={i}>
                      {when(row.day)} · {row.sale} / {row.ref} · {row.kind}{" "}
                      {money(row.amount)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            <h2>
              {formMode === "open"
                ? "New " + sale
                : formMode === "advance"
                  ? "Update stage"
                  : formMode === "payment"
                    ? "Record payment"
                    : "Record refund"}{" "}
              · {formMode === "open" ? customer?.name : selected?.ref}
            </h2>
            {formMode === "advance" && selected ? (
              <StageFields selected={selected} />
            ) : (
              <>
                <label>
                  {formMode === "open"
                    ? "Sale reference"
                    : "Transaction reference"}
                  <input name="ref" {...reference} />
                </label>
                <p className="hint">
                  Unique workspace code. Keep personal details out of
                  references.
                </p>
                {formMode === "open" && (
                  <>
                    <label>
                      {business ? "Opportunity title" : "Order description"}
                      <input name="title" required maxLength={100} />
                    </label>
                    <label>
                      Source campaign
                      <select name="campaign">
                        <option value="">Unassigned</option>
                        {data.campaigns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {readable(c.title)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <label>
                  {formMode === "open" ? "Sale value (USD)" : "Amount (USD)"}
                  <input
                    inputMode="decimal"
                    required
                    name={formMode === "open" ? "value" : "amount"}
                  />
                </label>
              </>
            )}
            <label>
              Effective date
              <input
                name="day"
                required
                type="date"
                min="2000-01-01"
                max={today}
                defaultValue={today}
              />
            </label>
          </>
        )}
        <div className="row">
          <Button type="submit">
            {saving
              ? "Saving…"
              : formMode === "import"
                ? preview
                  ? "Confirm import"
                  : "Review file"
                : formMode === "erase"
                  ? "Confirm removal"
                  : formMode === "advance"
                    ? "Save stage"
                    : formMode === "open"
                      ? "Save " + sale
                      : formMode === "payment" || formMode === "refund"
                        ? "Confirm " + formMode
                        : "Save " + noun}
          </Button>
          {(mode || customer || dirty) && (
            <Button type="button" variant="outline" onClick={() => change()}>
              Cancel
            </Button>
          )}
        </div>
      </fieldset>
    </form>
  );
  return (
    <main className={"page " + styles.root + " " + css.root}>
      <PageHead
        title="Sales CRM"
        over={back}
        actions={
          <>
            <Link className="btn-link" href={home + "/performance"}>
              Marketing performance
            </Link>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => change("import")}
            >
              Import
            </Button>
            <Button variant="outline" onClick={() => download(data)}>
              <Download size={16} aria-hidden />
              Export both markets
            </Button>
          </>
        }
      >
        Owner view · Review sales and record transactions in USD.
      </PageHead>
      <div className={styles.toolbar + " " + css.controls}>
        <div className="segments" role="group" aria-label="Business model">
          {segments.map((s) => (
            <button
              key={s}
              aria-pressed={segment === s}
              disabled={saving}
              onClick={() => {
                if (s !== segment && change("", "", "")) {
                  pick(s);
                  filter("");
                  show("all");
                }
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <input
          aria-label="Sales month"
          type="month"
          value={month}
          onChange={(e) => {
            if (period.safeParse(e.target.value).success)
              choose(e.target.value);
          }}
        />
        <Button
          disabled={saving}
          onClick={() => {
            if (change("create"))
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLInputElement>("main form input[name=name]")
                  ?.focus(),
              );
          }}
        >
          <Plus aria-hidden size={16} />
          New {noun}
        </Button>
      </div>
      <section className={styles.summary} aria-label="Sales summary">
        <div className={styles.heading}>
          <span>
            {business ? "Business" : "Consumer"} revenue · {monthName(month)}
          </span>
          <small>By transaction date</small>
        </div>
        <dl>
          {[
            ["Net receipts", money(report.month.net)],
            ["Payments", money(report.month.sales)],
            ["Refunds", money(report.month.refunds)],
            ["New paying " + noun + "s", report.month.customers],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p>
          {business ? "Open pipeline" : "Pending orders"} today ·{" "}
          {money(openValue)} &nbsp; / &nbsp; {dueCount}{" "}
          {dueCount === 1 ? "review" : "reviews"} due
        </p>
      </section>
      {!!report.campaigns.length && (
        <details className="card">
          <summary>Monthly net by campaign</summary>
          {report.campaigns.map((c) => (
            <p className={styles.toolbar} key={c.id}>
              <span>{campaignName(c.id)}</span>
              <b>{money(c.net)}</b>
            </p>
          ))}
        </details>
      )}
      {!!groups.length && (
        <details className="card">
          <summary>Do new customers come back?</summary>
          <div className="stack">
            <div
              className="scroll"
              tabIndex={0}
              role="region"
              aria-label="Customers by first purchase"
            >
              <table className="table">
                <caption className="sr-only">
                  Customers grouped by the month of their first payment
                </caption>
                <thead>
                  <tr>
                    {[
                      "First payment",
                      "New customers",
                      "Bought again in " + returnDays + " days",
                      "Net so far",
                      "Net per customer",
                    ].map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.month}>
                      <th scope="row">{monthName(g.month)}</th>
                      <td>{g.buyers}</td>
                      <td>
                        {g.returned}{" "}
                        {g.open
                          ? "so far"
                          : "· " +
                            Math.round((g.returned / g.buyers) * 100) +
                            "%"}
                      </td>
                      <td>{money(g.net)}</td>
                      <td>{money(Math.round(g.net / g.buyers))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">
              The last six months with new customers. A percentage appears when
              every customer of that month had {returnDays} days to return.
            </p>
          </div>
        </details>
      )}
      <div className={css.columns}>
        <section className="card stack" aria-label="Profiles">
          <h2>
            {business ? "Accounts" : "Customers"} · {report.customers.length}
          </h2>
          <label>
            Find a profile or sale
            <input
              disabled={saving || dirty}
              type="search"
              value={search}
              onChange={(e) => {
                filter(e.target.value);
                change("", "", "");
              }}
            />
          </label>
          <select
            disabled={saving || dirty}
            aria-label="Filter profiles"
            value={view}
            onChange={(e) => {
              show(e.target.value);
              change("", "", "");
            }}
          >
            <option value="all">All profiles</option>
            <option value="due">Review due</option>
            <option value="repeat">Repeat buyers</option>
            <option value="blocked">Do not contact</option>
          </select>
          <div className={css.list}>
            {matches.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === customer?.id && formMode !== "create"}
                disabled={saving}
                onClick={() => change("", c.id, "")}
              >
                <b>{c.name}</b>
                <span>
                  {money(c.net)} · {c.paid} paid
                </span>
                {c.blocked ? (
                  <small>Do not contact</small>
                ) : c.due ? (
                  <small>
                    {c.due <= today ? "Due" : "Review"} · {when(c.due)}
                  </small>
                ) : null}
              </button>
            ))}
          </div>
          {!matches.length && (
            <p className="hint">
              {report.customers.length
                ? "No matching profiles."
                : "Add your first " + noun + " to get started."}
            </p>
          )}
        </section>
        <div className="stack" aria-live="polite">
          {error && (
            <p role="alert" className="banner bad">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="banner">
              {status}
            </p>
          )}
          {dialog ||
            (customer && (
              <>
                <section className="card stack">
                  <div className={styles.toolbar}>
                    <h2>{customer.name}</h2>
                    {!customer.erased && (
                      <Button
                        onClick={() => change("edit", customer.id)}
                        variant="outline"
                      >
                        Edit profile
                      </Button>
                    )}
                  </div>
                  {customer.decision && (
                    <p>Decision makers · {customer.decision}</p>
                  )}
                  {customer.email && <p>{customer.email}</p>}
                  {customer.phone && (
                    <p>
                      <a className="link" href={"tel:" + dial(customer.phone)}>
                        {customer.phone}
                      </a>
                    </p>
                  )}
                  <p className="hint">
                    {customer.blocked
                      ? "Do not contact"
                      : customer.due
                        ? "Review on " + when(customer.due)
                        : "No review scheduled"}
                  </p>
                  <p>
                    Lifetime net <b>{money(customer.net)}</b> · {customer.paid}{" "}
                    paid{" "}
                    {customer.paid === 1
                      ? sale
                      : business
                        ? "opportunities"
                        : "orders"}{" "}
                    {customer.paid > 1 && "· Repeat buyer"}
                  </p>
                  {!customer.erased && (
                    <div className={styles.toolbar}>
                      <Button onClick={() => change("open", customer.id)}>
                        <Plus aria-hidden />
                        New {sale}
                      </Button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => change("erase", customer.id)}
                      >
                        Remove details
                      </button>
                    </div>
                  )}
                </section>
                {selected && (
                  <section className="card stack">
                    <label>
                      {business ? "Opportunities" : "Orders"}
                      <select
                        value={selected.ref}
                        onChange={(e) => focus(e.target.value)}
                      >
                        {sales.map((s) => (
                          <option key={s.id} value={s.ref}>
                            {s.ref} · {s.title} · {current(s).stage}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className={styles.toolbar}>
                      <h2>{selected.title}</h2>
                      <b className={css.badge}>{current(selected).stage}</b>
                    </div>
                    <p className="hint">
                      {selected.ref} · {campaignName(selected.campaign ?? "")}
                    </p>
                    <SaleDetails
                      s={selected}
                      rows={data.entries.filter((r) => r.sale === selected.ref)}
                      start={(panel) =>
                        change(panel, customer.id, selected.ref)
                      }
                    />
                  </section>
                )}
              </>
            ))}
        </div>
      </div>
    </main>
  );
}
function SaleDetails({
  s,
  rows,
  start,
}: {
  s: Sale;
  rows: Entry[];
  start: (mode: string) => void;
}) {
  const stage = current(s).stage,
    amount = totals(rows);
  const canPay =
    ["Won", "Ordered", "Fulfilled"].includes(stage) && amount.net < s.value;
  return (
    <>
      <div className={styles.comparison}>
        <div>
          <span>Value</span>
          <b>{money(s.value)}</b>
        </div>
        <div>
          <span>Refunded</span>
          <b>{money(amount.refunds)}</b>
        </div>
        <div>
          <span>Net paid</span>
          <b>{money(amount.net)}</b>
        </div>
      </div>
      <div className="row">
        {!!next[stage].length && (
          <Button variant="outline" onClick={() => start("advance")}>
            Update stage
          </Button>
        )}
        {canPay && (
          <Button onClick={() => start("payment")}>Record payment</Button>
        )}
        {amount.net > 0 && (
          <Button variant="outline" onClick={() => start("refund")}>
            Record refund
          </Button>
        )}
      </div>
      {stage === "Returned" && amount.net > 0 && (
        <p className="hint">
          Return recorded. Record the refund separately when issued.
        </p>
      )}
      <h3>Activity</h3>
      <ol className={css.history}>
        {[
          ...s.history.map((h) => ({
            day: h.day,
            text: h.stage + (h.reason ? " · " + h.reason : ""),
          })),
          ...rows.map((r) => ({
            day: r.day,
            text:
              (r.kind === "payment" ? "Payment" : "Refund") +
              " · " +
              money(r.amount) +
              " · " +
              r.ref,
          })),
        ]
          .sort((a, b) => b.day.localeCompare(a.day))
          .map((e, i) => (
            <li key={i}>
              <time dateTime={e.day}>{when(e.day)}</time>
              <span>{e.text}</span>
            </li>
          ))}
      </ol>
    </>
  );
}
function StageFields({ selected }: { selected: Sale }) {
  const stages = next[current(selected).stage];
  const [stage, pick] = useState<Stage>(stages[0]!);
  return (
    <>
      <label>
        Next stage
        <select
          name="stage"
          value={stage}
          onChange={(e) => pick(e.target.value as Stage)}
        >
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {needsReason(stage) && (
        <label>
          Outcome reason
          <select required name="reason" defaultValue="">
            <option value="">Choose a reason</option>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
