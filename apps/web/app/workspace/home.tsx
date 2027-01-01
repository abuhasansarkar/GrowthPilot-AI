"use client";
import { channelName } from "../../../../packages/contracts/website";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  ArrowRight,
  Sparkles,
  Users,
  Building2,
  CircleCheckBig,
  CalendarClock,
  TriangleAlert,
  Send,
  Check,
  ChevronRight,
  BookOpenCheck,
  Eye,
  ChartColumn,
  MessageSquareQuote,
  Plug,
} from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import type { Change, Detail } from "../../../../packages/contracts/access";
import {
  attention,
  wall,
  type CalendarData,
} from "../../../../packages/contracts/calendar";
import type { Allowance } from "../../../../packages/contracts/billing";
import type { Hub } from "../../../../packages/contracts/hub";
import { day, type Library } from "../../../../packages/contracts/planner";
import type { QueueData } from "../../../../packages/contracts/review";
import { forgetBusiness, keptBusiness } from "../business";
import { request } from "../request";
import { Flight } from "./flight";
import { Agenda } from "./agenda";
import { Notices } from "./notices";
import { useShell, useGuard, useWhen } from "./shell";
import { ChannelIcon, Empty, Loading, PageHead, Pill, when } from "./ui";
const path = "/v1/workspaces";
export function Home() {
  const { user, list, current, busy, error, refresh, setBusy, setError } =
    useShell();
  const [changed, dirty] = useState(false);
  const discard = "Discard the workspace details you entered?";
  useGuard(changed, discard);
  const [creating, setCreating] = useState(false),
    [pending, setPending] = useState(""),
    [info, setInfo] = useState("");
  useEffect(() => setPending(sessionStorage.getItem("invitation") || ""), []);
  // Somebody who planned a month on the home page goes straight to the form.
  const first = !busy && !error && !list.length && !user.mfaReminder;
  useEffect(() => {
    if (first && !sessionStorage.getItem("invitation") && keptBusiness())
      setCreating(true);
  }, [first]);
  useEffect(() => {
    setCreating(false);
    dirty(false);
    setInfo("");
  }, [current?.id]);
  function clearInvite() {
    sessionStorage.removeItem("invitation");
    setPending("");
  }
  async function accept(input: Change, id: string) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await request(path + "/" + id + "/access", input);
      clearInvite();
      await refresh(id);
      setInfo("Access updated.");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const clients = list.filter((w) => w.role === "owner");
  return (
    <main className="page gp-home">
      <PageHead
        over={current && "My workspaces"}
        title={current?.name ?? "My workspaces"}
        actions={
          !user.mfaReminder &&
          (creating || !!list.length || !!error) && (
            <Button
              variant={current || creating ? "outline" : "default"}
              onClick={() => {
                if (!changed || confirm(discard)) {
                  dirty(false);
                  setCreating(!creating);
                }
              }}
              disabled={busy}
            >
              {!creating && <Plus aria-hidden />}
              {creating ? "Cancel" : "New workspace"}
            </Button>
          )
        }
      >
        {current ? (
          <span className="gp-meta">
            <b>{current.role}</b>
            <CalendarClock size={15} aria-hidden />
            {current.timezone.replaceAll("_", " ")}
          </span>
        ) : (
          "Each workspace keeps one business, its content and its team private."
        )}
      </PageHead>
      {user.mfaReminder && (
        <aside role="alert" className="banner warn">
          <strong>Protect your account with 2FA</strong>
          <p>
            Your first seven days have ended.{" "}
            <Link className="underline" href="/workspace/settings#security">
              Set up two-factor authentication
            </Link>{" "}
            to create or manage a workspace as an owner.
          </p>
        </aside>
      )}
      {error && (
        <div role="alert" className="banner bad">
          {error}{" "}
          <button className="underline" onClick={() => refresh(current?.id)}>
            Refresh
          </button>
        </div>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      {pending && (
        <section className="card stack mb-5">
          <h2>
            <Users aria-hidden />
            Workspace invitation
          </h2>
          <p>Accept using the verified address that received this link.</p>
          <div className="row">
            <Button
              disabled={busy}
              onClick={() =>
                accept(
                  { action: "accept", token: pending.split(".")[1]! },
                  pending.split(".")[0]!,
                )
              }
            >
              Accept invitation
            </Button>
            <Button variant="outline" onClick={clearInvite}>
              Dismiss
            </Button>
          </div>
        </section>
      )}
      {creating ? (
        <Create dirty={dirty} close={() => setCreating(false)} />
      ) : current ? (
        <Overview key={current.id} workspace={current}>
          {clients.length > 1 && (
            <section className="card stack" aria-label="Clients">
              <h2>
                <Users aria-hidden />
                Clients
              </h2>
              <div className="divided">
                {clients.map((c) => (
                  <div key={c.id}>
                    <b>{c.name}</b>
                    <p className="row">
                      <Link
                        className="link"
                        prefetch={false}
                        aria-label={"Open portal for " + c.name}
                        href={"/workspace/portal/" + c.id}
                      >
                        Open portal
                      </Link>
                      <Link
                        className="link"
                        prefetch={false}
                        aria-label={"Open automation for " + c.name}
                        href={"/workspace/automation/" + c.id}
                      >
                        Open automation
                      </Link>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </Overview>
      ) : busy ? (
        <Loading />
      ) : !list.length && !user.mfaReminder && !error ? (
        <section className="gp-hero">
          <Flight />
          <div>
            <small>
              <Sparkles size={15} aria-hidden />
              No workspaces yet
            </small>
            <h2>Set up your first workspace</h2>
            <p>
              Start with your business name, then plan your first campaign.
              Joining a team? Open the invitation from your inbox.
            </p>
            <button
              type="button"
              className="btn-link"
              onClick={() => setCreating(true)}
            >
              <Plus aria-hidden />
              New workspace
            </button>
          </div>
        </section>
      ) : (
        <Empty
          icon={Building2}
          title={list.length ? "Choose a workspace" : "No workspaces yet"}
        >
          <p>
            {user.mfaReminder
              ? "Set up 2FA to create a workspace, or use an invitation to join a team."
              : "Create a workspace for your business, or open the invitation link from your team."}
          </p>
        </Empty>
      )}
    </main>
  );
}
function Create({
  close,
  dirty,
}: {
  close: () => void;
  dirty: (value: boolean) => void;
}) {
  const { refresh, setError, setBusy, busy } = useShell();
  const router = useRouter();
  // The server decides. Without an answer the form is open and the server says no.
  const [allowed, setAllowed] = useState<Allowance | "unknown">();
  useEffect(() => {
    const ctrl = new AbortController();
    request<Allowance>(
      "/v1/account/allowance",
      undefined,
      undefined,
      ctrl.signal,
    )
      .then(setAllowed)
      .catch(() => {
        if (!ctrl.signal.aborted) setAllowed("unknown");
      });
    return () => ctrl.abort();
  }, []);
  const [kept] = useState(keptBusiness);
  const [name, setName] = useState(""),
    [city, setCity] = useState(kept?.city ?? ""),
    [service, setService] = useState(kept?.service ?? ""),
    [zone, setZone] = useState(
      () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
    [zones] = useState(() => [
      "UTC",
      ...(Intl.supportedValuesOf?.("timeZone") ?? []),
    ]),
    [issue, setIssue] = useState<{ field: string; text: string }>();
  const describe = (field: string) =>
    issue?.field === field
      ? { "aria-invalid": true as const, "aria-describedby": "workspace-error" }
      : {};
  const invalid = (field: string) =>
    issue?.field === field && (
      <span role="alert" id="workspace-error">
        {issue.text}
      </span>
    );
  if (!allowed) return <Loading />;
  const rule = allowed === "unknown" ? null : allowed;
  if (rule?.workspace)
    return (
      <section className="card stack" aria-label="Another workspace">
        <h2>
          <Building2 aria-hidden />
          More than one workspace
        </h2>
        <p>{rule.message}</p>
        <p className="hint">
          Each workspace has its own plan, credits, content and team.
        </p>
        <Link
          className="btn-link primary justify-self-start"
          prefetch={false}
          href={"/workspace/billing/" + rule.workspace.id}
        >
          Open Billing for {rule.workspace.name}
          <ArrowRight aria-hidden />
        </Link>
      </section>
    );
  return (
    <div className="gp-create">
      <form
        method="post"
        className="card stack"
        noValidate
        onChange={() => {
          dirty(true);
          setIssue(undefined);
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = event.currentTarget;
          const values = Object.fromEntries(new FormData(form));
          function warn(field: string, text: string) {
            setIssue({ field, text });
            (form.elements.namedItem(field) as HTMLInputElement).focus();
          }
          if (!name.trim()) return warn("name", "Enter a business name.");
          try {
            new Intl.DateTimeFormat("en", { timeZone: zone.trim() });
          } catch {
            return warn(
              "timezone",
              "Choose a time zone from the list, or enter UTC.",
            );
          }
          if (!/^$|^\/[a-z0-9/_-]+$/i.test(String(values.cta)))
            return warn(
              "cta",
              "Enter a path starting with /, such as /quote. Leave out the website address.",
            );
          setBusy(true);
          setError("");
          try {
            const result = await request<{ id: string }>(path, {
              ...values,
              timezone: zone.trim(),
            });
            dirty(false);
            forgetBusiness();
            close();
            await refresh(result.id);
            if (rule?.next === "plan")
              router.push("/workspace/billing/" + result.id);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <div>
          <h2>
            <Building2 aria-hidden />
            New workspace
          </h2>
          <p>
            Only the business name is required. You can edit these details later
            in Brand Hub.
          </p>
        </div>
        {rule && <p className="banner">{rule.message}</p>}
        <label>
          Business name
          <input
            name="name"
            required
            maxLength={80}
            autoFocus
            placeholder="e.g. Lakeview Ceramics"
            value={name}
            onChange={(e) => setName(e.target.value)}
            {...describe("name")}
          />
        </label>
        {invalid("name")}
        <div className="fields">
          <div>
            <label>
              Time zone
              <input
                name="timezone"
                list="gp-zones"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                required
                maxLength={80}
                {...describe("timezone")}
              />
            </label>
            <datalist id="gp-zones">
              {zones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
            {invalid("timezone")}
          </div>
          <label>
            Locale
            <select name="locale">
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
            </select>
          </label>
        </div>
        <div className="gp-optional">
          <b>Business details</b>
          <small>Optional</small>
        </div>
        <div className="fields">
          <label>
            City
            <input
              name="city"
              maxLength={80}
              placeholder="e.g. London"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </label>
          <label>
            Service
            <input
              name="service"
              maxLength={140}
              placeholder="e.g. Pottery classes"
              value={service}
              onChange={(e) => setService(e.target.value)}
            />
          </label>
        </div>
        <label>
          Call to action
          <input
            name="cta"
            placeholder="/quote"
            maxLength={100}
            {...describe("cta")}
          />
        </label>
        {invalid("cta") || (
          <small>
            Use the page path customers should visit, such as /book.
          </small>
        )}
        <Button disabled={busy} className="justify-self-start">
          Create workspace
          <ArrowRight aria-hidden />
        </Button>
      </form>
      <aside className="stack" aria-label="Workspace preview">
        <div className="gp-preview">
          <small>Workspace preview</small>
          <div className="gp-initial">
            {Array.from(name.trim())[0]?.toUpperCase() || (
              <Building2 aria-hidden />
            )}
          </div>
          <strong>{name.trim() || "Your business"}</strong>
          <p>
            {[service.trim(), city.trim()].filter(Boolean).join(" · ") ||
              "Private workspace"}
          </p>
          <span>
            <CalendarClock size={16} aria-hidden />
            {zone.replaceAll("_", " ") || "Time zone"}
          </span>
        </div>
        <div className="card stack">
          <h2>What happens next?</h2>
          <p>Confirm your offer in Brand Hub, then plan your first campaign.</p>
          <p>
            New posts start as drafts. You decide who reviews them and when they
            go out.
          </p>
        </div>
      </aside>
    </div>
  );
}
type Data = {
  hub?: Hub;
  library?: Library;
  queue?: QueueData;
  calendar?: CalendarData;
};
function Overview({
  workspace: w,
  children,
}: {
  workspace: Detail;
  children: ReactNode;
}) {
  const { overview } = useShell(),
    recorded = useWhen();
  const [data, setData] = useState<Data>(),
    [failed, setFailed] = useState(false);
  const plans = ["owner", "editor"].includes(w.role),
    publishes = w.role !== "viewer";
  useEffect(() => {
    const controller = new AbortController();
    const root = path + "/" + w.id;
    const today = wall(Date.now(), w.timezone).slice(0, 10);
    const get = <T,>(allowed: boolean, url: string) =>
      allowed
        ? request<T>(root + url, undefined, undefined, controller.signal)
        : Promise.resolve(undefined);
    void Promise.allSettled([
      get<Hub>(true, "/brand"),
      get<Library>(plans, "/campaigns"),
      get<QueueData>(publishes, "/reviews"),
      get<CalendarData>(
        publishes,
        "/calendar?from=" + today + "&to=" + day(today, 60),
      ),
    ]).then(([hub, library, queue, calendar]) => {
      if (controller.signal.aborted) return;
      const value = <T,>(r: PromiseSettledResult<T>) =>
        r.status === "fulfilled" ? r.value : undefined;
      setFailed(
        [hub, library, queue, calendar].some((r) => r.status === "rejected"),
      );
      setData({
        hub: value(hub),
        library: value(library),
        queue: value(queue),
        calendar: value(calendar),
      });
    });
    return () => controller.abort();
  }, [w]);
  const url = (key: string) => "/workspace/" + key + "/" + w.id;
  const rows = data?.queue?.rows,
    items = data?.calendar?.items;
  const review = rows?.filter((r) => r.state === "in_review"),
    changes = rows?.filter((r) => r.state === "changes_requested").length ?? 0,
    next = items
      ?.filter(
        (i) => i.status === "scheduled" && Date.parse(i.due) > Date.now(),
      )
      .sort((a, b) => Date.parse(a.due) - Date.parse(b.due)),
    problems = items?.filter((i) => attention.includes(i.status));
  // Only the assigned reviewer can decide, so other items are listed apart.
  const seat = data?.queue?.membership,
    mine = review?.filter((r) => r.reviewer === seat) ?? [],
    others = review?.filter((r) => r.reviewer !== seat) ?? [];
  const facts = data?.hub?.facts;
  const campaigns = data?.library?.campaigns.filter(
    (c) => !c.snapshot.cancelled,
  );
  const steps = [
    {
      name: "Verify your brand facts",
      text: "Confirm the offer and call to action that content may use.",
      done:
        !!facts?.some((f) => f.state === "approved" && f.field === "offer") &&
        !!(
          w.cta ||
          facts?.some((f) => f.field === "cta" && f.state === "approved")
        ),
      href: url("brand"),
    },
    {
      name: "Plan four weeks",
      text: "Describe the campaign and choose how many posts you need.",
      done: !!campaigns?.some((c) => c.snapshot.plan),
      href: url("plan"),
    },
    {
      name: "Write and send for review",
      text: "Generate drafts, check sources and image rights, then submit.",
      done: !!rows?.length,
      href: url("studio"),
    },
    {
      name: "Schedule approved posts",
      text: "Pick a time and check the delivery status in the calendar.",
      done: !!items?.some(
        (p) => !["cancelled", "blocked", "failed"].includes(p.status),
      ),
      href: url("calendar"),
    },
  ];
  const step = steps.findIndex((s) => !s.done);
  const desk = url(w.role === "reviewer" ? "portal" : "reviews"),
    ready = data?.calendar?.ready ?? [],
    issues = overview?.issues ?? [];
  const last = campaigns
    ?.filter((c) => c.snapshot.plan)
    .map((c) => day(c.snapshot.brief.start, 27))
    .sort()
    .at(-1);
  // One suggestion at a time, starting with what blocks other people.
  const unresolvedDelivery =
    w.role === "owner"
      ? rows?.find((r) =>
          ["uncertain", "conflict"].includes(r.delivery?.status ?? ""),
        )
      : undefined;
  const asking = overview?.waiting ?? 0;
  const task = !data
    ? undefined
    : asking
      ? {
          title:
            asking === 1
              ? "Answer a quote request"
              : "Answer " + asking + " quote requests",
          text: "Call while they are still looking for somebody.",
          href: url("leads"),
          go: "Open quote requests",
        }
      : unresolvedDelivery
        ? {
            title: "Check a previous delivery",
            text: unresolvedDelivery.snapshot.item.title,
            href: desk + "?item=" + unresolvedDelivery.id,
            go: "Inspect delivery",
          }
        : mine[0]
          ? {
              title: "Decide on " + mine[0].snapshot.item.title,
              text: "The team is waiting for you to approve it or ask for changes.",
              href: desk + "?item=" + mine[0].id,
              go: "Open the post",
            }
          : problems?.[0]
            ? {
                title: "Check a delivery that needs attention",
                text: problems[0].title,
                href: url("calendar") + "?item=" + problems[0].id,
                go: "Open the delivery",
              }
            : plans && changes
              ? {
                  title: "Rework the posts that came back",
                  text: "A reviewer asked for changes before approving them.",
                  href: url("reviews") + "?status=changes_requested",
                  go: "See the comments",
                }
              : w.role === "owner" && ready.length
                ? {
                    title: "Give approved posts a time",
                    text:
                      ready.length +
                      (ready.length === 1 ? " post is" : " posts are") +
                      " approved and not scheduled.",
                    href: url("calendar"),
                    go: "Open the calendar",
                  }
                : plans &&
                    step < 0 &&
                    last &&
                    last < day(wall(Date.now(), w.timezone).slice(0, 10), 7)
                  ? {
                      title: "Plan the next four weeks",
                      text: "Your latest plan ends on " + when(last) + ".",
                      href: url("plan"),
                      go: "Open the planner",
                    }
                  : undefined;
  const start = step >= 0 ? steps[step] : undefined;
  const fresh =
    plans && !!start && !rows?.length && !items?.length && !overview?.leads;
  const featured =
    task ??
    (start && plans && !failed
      ? {
          title: [
            "Start with your business",
            "Plan your first campaign",
            "Turn your plan into posts",
            "Choose when to publish",
          ][step],
          text: start.text,
          href: start.href,
          go: ["Set up brand", "Open planner", "Go to Studio", "Open calendar"][
            step
          ],
        }
      : undefined);
  return (
    <>
      {!data ? (
        <Loading rows={2} />
      ) : (
        <>
          {failed && (
            <p className="banner warn">
              Some figures could not be loaded. Reload the page to try again.
            </p>
          )}
          {data.calendar?.paused && (
            <p className="banner warn">
              Deliveries are paused. {data.calendar.pauseReason}{" "}
              <Link className="underline" href={url("calendar")}>
                Open the calendar
              </Link>{" "}
              {w.role === "owner"
                ? "to review the queue before resuming."
                : "for details."}
            </p>
          )}
          {!!issues.length && (
            <div className="banner warn" role="alert">
              {issues.map((i) => (
                <Link key={i.text} className="mr-4 underline" href={i.href}>
                  {i.text}
                </Link>
              ))}
            </div>
          )}
          {featured && (
            <section className="gp-hero" aria-label="Next step">
              <Flight />
              <div>
                <small>
                  <Sparkles size={15} aria-hidden />
                  {task
                    ? "Next action"
                    : "Getting started · Step " +
                      (step + 1) +
                      " of " +
                      steps.length}
                </small>
                <h2>{featured.title}</h2>
                <p>{featured.text}</p>
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={featured.href}
                >
                  {featured.go}
                  <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            </section>
          )}
          {!fresh && (publishes || overview?.leads != null) && (
            <div className="tiles">
              {publishes && (
                <>
                  <Link
                    className="tile"
                    prefetch={false}
                    href={
                      desk + (w.role === "reviewer" ? "" : "?status=in_review")
                    }
                  >
                    <span>
                      <CircleCheckBig aria-hidden />
                      Waiting for review
                    </span>
                    <b>{review?.length ?? "–"}</b>
                    <small>
                      {[
                        mine.length && mine.length + " for you to decide",
                        changes && changes + " returned with changes",
                      ]
                        .filter(Boolean)
                        .join(", ") ||
                        (others.length
                          ? "With the reviewer"
                          : "Nothing to decide")}
                    </small>
                  </Link>
                  <Link
                    className="tile"
                    prefetch={false}
                    href={
                      url("calendar") +
                      "?view=list&status=scheduled" +
                      (next?.[0] ? "&date=" + next[0].local.slice(0, 10) : "")
                    }
                  >
                    <span>
                      <CalendarClock aria-hidden />
                      Scheduled
                    </span>
                    <b>{next?.length ?? "–"}</b>
                    <small>
                      {next?.[0]
                        ? "Next on " + when(next[0].local)
                        : (w.role === "reviewer"
                            ? "None of your items"
                            : "Nothing") + " in the next 60 days"}
                    </small>
                  </Link>
                  <Link
                    className="tile"
                    prefetch={false}
                    href={url("calendar")}
                  >
                    <span>
                      <Send aria-hidden />
                      Ready to schedule
                    </span>
                    <b>{data.calendar?.ready.length ?? "–"}</b>
                    <small>Approved, no time set</small>
                  </Link>
                  <Link
                    className={"tile" + (problems?.length ? " alert" : "")}
                    prefetch={false}
                    href={url("calendar")}
                  >
                    <span>
                      <TriangleAlert aria-hidden />
                      Needs attention
                    </span>
                    <b>{problems?.length ?? "–"}</b>
                    <small>
                      {problems?.length
                        ? "Check these deliveries"
                        : "No delivery problems"}
                    </small>
                  </Link>
                </>
              )}
              {overview?.leads != null && (
                <Link
                  className="tile"
                  prefetch={false}
                  href={url(asking ? "leads" : "insights")}
                >
                  <span>
                    {asking ? (
                      <MessageSquareQuote aria-hidden />
                    ) : (
                      <ChartColumn aria-hidden />
                    )}
                    Leads
                  </span>
                  <b>{overview.leads}</b>
                  <small>
                    Forms sent in the last 7 days
                    {asking ? ", " + asking + " waiting for you" : ""}
                  </small>
                </Link>
              )}
            </div>
          )}
        </>
      )}
      <div className={"cols main-aside " + (fresh ? "gp-first" : "mt-4")}>
        <div className="stack">
          {data && plans && step >= 0 && (
            <section className="card stack">
              <div className="row between">
                <h2>Getting started</h2>
                <span className="meta">
                  {steps.filter((s) => s.done).length} of {steps.length} done
                </span>
              </div>
              <progress
                className="gp-progress"
                aria-label="Workspace setup"
                value={steps.filter((s) => s.done).length}
                max={steps.length}
              />
              <div className="steps">
                {steps.map((s, i) => (
                  <Link
                    key={s.name}
                    href={s.href}
                    prefetch={false}
                    className={s.done ? "done" : i === step ? "next" : ""}
                  >
                    <span className="mark">
                      {s.done ? <Check size={15} aria-label="Done" /> : i + 1}
                    </span>
                    <span>
                      <b>{s.name}</b>
                      <small>{s.text}</small>
                    </span>
                    <ChevronRight aria-hidden />
                  </Link>
                ))}
              </div>
            </section>
          )}
          {!!next?.length && (
            <Agenda items={next} timezone={w.timezone} url={url("calendar")} />
          )}
          {(
            [
              ["Ready for your review", mine],
              ["Waiting for a reviewer", others],
            ] as const
          ).map(
            ([title, items]) =>
              !!items.length && (
                <section key={title} className="card stack">
                  <div className="row between">
                    <h2>{title}</h2>
                    <Link
                      className="link text-sm"
                      href={
                        desk +
                        (w.role === "reviewer" ? "" : "?status=in_review")
                      }
                    >
                      See all
                    </Link>
                  </div>
                  <div>
                    {items.slice(0, 4).map((r) => (
                      <Link
                        key={r.id}
                        className="item"
                        prefetch={false}
                        href={desk + "?item=" + r.id}
                      >
                        <ChannelIcon name={r.snapshot.item.channel} />
                        <span>
                          <b>{r.snapshot.item.title}</b>
                          <small>
                            {channelName(r.snapshot.item.channel)}, planned for{" "}
                            {when(r.snapshot.item.date)}
                          </small>
                        </span>
                        <Pill state={r.state} />
                      </Link>
                    ))}
                  </div>
                </section>
              ),
          )}
          {!publishes && (
            <section className="card stack">
              <h2>
                <Eye aria-hidden />
                View access
              </h2>
              <p>
                You can read the brand facts and results. Ask the owner if you
                need to edit or approve content.
              </p>
            </section>
          )}
          {publishes && <Notices wid={w.id} link={desk} />}
        </div>
        <div className="stack">
          {overview?.last && (
            <section className="card stack tight">
              <h2>
                <Send aria-hidden />
                Last confirmed delivery
              </h2>
              <Link
                className="item -mx-2 w-auto!"
                prefetch={false}
                href={desk + "?item=" + overview.last.id}
              >
                <ChannelIcon name={overview.last.channel} />
                <span>
                  <b>{overview.last.title}</b>
                  <small>
                    {channelName(overview.last.channel)},{" "}
                    {recorded(overview.last.at)}
                  </small>
                </span>
              </Link>
            </section>
          )}
          {!!overview?.channels.length && (
            <section className="card stack">
              <div className="row between">
                <h2>
                  <Plug aria-hidden />
                  Channels
                </h2>
                <Link
                  className="link text-sm"
                  prefetch={false}
                  href={url("reviews") + "?view=channels"}
                >
                  Manage
                </Link>
              </div>
              <ul className="stack tight">
                {overview.channels.map((c) => (
                  <li key={c.name} className="row between">
                    <span className="flex items-center gap-2.5 text-sm font-semibold">
                      <ChannelIcon name={c.name} small />
                      {channelName(c.name)}
                    </span>
                    <Pill
                      tone={
                        c.state === "connected"
                          ? "good"
                          : c.state === "reconnect"
                            ? "warn"
                            : "plain"
                      }
                    >
                      {c.state === "connected"
                        ? c.demo
                          ? "Demo connected"
                          : "Connected"
                        : c.state === "reconnect"
                          ? "Reconnect"
                          : "Not connected"}
                    </Pill>
                  </li>
                ))}
              </ul>
              {!overview.channels.some((c) => c.name === "WordPress") && (
                <p className="hint">
                  The website test asks for its password at each delivery and
                  never keeps it.
                </p>
              )}
            </section>
          )}
          <section className="card stack">
            <div className="row between">
              <h2>
                <Building2 aria-hidden />
                Business profile
              </h2>
              {w.role === "owner" && (
                <Link
                  className="link text-sm"
                  prefetch={false}
                  href="/workspace/settings#profile"
                >
                  Edit
                </Link>
              )}
            </div>
            <dl className="facts">
              {[
                ["City", w.city],
                ["Service", w.service],
                ["Call to action", w.cta],
              ].map(([field, value]) => (
                <div key={field}>
                  <dt>{field}</dt>
                  <dd>{value || "Not set"}</dd>
                </div>
              ))}
            </dl>
            <Link className="btn-link" prefetch={false} href={url("brand")}>
              <BookOpenCheck size={16} aria-hidden />
              Open Brand Hub
            </Link>
          </section>
          {children}
        </div>
      </div>
    </>
  );
}
