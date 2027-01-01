"use client";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as Press,
  type ToggleEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PanelLeftOpen,
  PanelLeftClose,
  Bell,
  CircleHelp,
  Coins,
  Compass,
  House,
  Lightbulb,
  PenLine,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import { noticeText, type Inbox } from "../../../../packages/contracts/agency";
import type { Found } from "../../../../packages/contracts/tools";
import { request } from "../request";
import { useShell, useWhen } from "./shell";
import { ChannelIcon, Pill, readable } from "./ui";
type Page = { label: string; href: string; icon: LucideIcon };
type Choice = {
  key: string;
  label: string;
  note?: string;
  href: string;
  icon?: LucideIcon;
  channel?: string;
};
export function Bar({
  pages,
  leave,
  compact,
  toggleRail,
}: {
  pages: Page[];
  leave: () => boolean;
  compact: boolean;
  toggleRail: () => void;
}) {
  const { current: w, overview, inbox, setInbox } = useShell(),
    when = useWhen();
  const toolbar = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false),
    [shown, show] = useState(""),
    [failed, fail] = useState("");
  useEffect(() => {
    if (!w) return;
    const press = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (
          toolbar.current &&
          !toolbar.current.closest("[inert]") &&
          !document.querySelector("dialog[open]")
        )
          setOpen(true);
      }
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [w]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const credits = overview?.credits;
  const left = credits && Math.max(0, credits.limit - credits.used);
  const writes = !!w && ["owner", "editor"].includes(w.role);
  async function readAll() {
    if (!w) return;
    fail("");
    const root = "/v1/workspaces/" + w.id + "/notices";
    try {
      await request(root, { action: "read" });
      setInbox(await request<Inbox>(root));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const go = (e: { preventDefault: () => void }) => {
    if (!leave()) e.preventDefault();
  };
  // The content of a closed panel stays out of the page.
  const panel = (id: string) => ({
    id,
    popover: "auto" as const,
    className: "pop stack",
    onToggle: (e: ToggleEvent<HTMLDivElement>) =>
      show((now) => (e.newState === "open" ? id : now === id ? "" : now)),
  });
  const hide = (id: string) => document.getElementById(id)?.hidePopover();
  return (
    <section ref={toolbar} className="bar" aria-label="Quick tools">
      <button
        type="button"
        className="gp-collapse bar-button"
        aria-expanded={!compact}
        aria-controls="navigation"
        onClick={toggleRail}
        aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
        title={compact ? "Expand sidebar" : "Collapse sidebar"}
      >
        {compact ? (
          <PanelLeftOpen aria-hidden />
        ) : (
          <PanelLeftClose aria-hidden />
        )}
      </button>
      {w && (
        <button
          type="button"
          className="finder"
          aria-keyshortcuts="Control+K"
          onClick={() => setOpen(true)}
        >
          <Search aria-hidden />
          <span className="gp-search-short" aria-hidden>
            Search
          </span>
          <span className="gp-search-full">
            {writes
              ? "Search, or describe a campaign to plan"
              : "Search or go to a page"}
          </span>
          <kbd>Ctrl K</kbd>
        </button>
      )}
      <div className="bar-end">
        {credits && !overview?.plan.unstarted && (
          <>
            <button type="button" className="bar-button" popoverTarget="usage">
              <Coins aria-hidden />
              {left}
              <span className="wide">credits left</span>
            </button>
            <div {...panel("usage")}>
              {shown === "usage" && (
                <>
                  <div className="stack tight">
                    <h2>
                      {credits.used} of {credits.limit} credits used
                    </h2>
                    <div className="meter" aria-hidden>
                      <i
                        style={{
                          width:
                            Math.min(
                              100,
                              (credits.used / credits.limit) * 100,
                            ) + "%",
                        }}
                      />
                    </div>
                    <p>
                      {credits.plan[0]!.toUpperCase() + credits.plan.slice(1)}{" "}
                      plan. Building a plan uses one credit. Writing its drafts
                      uses one for each post.{" "}
                      {w?.role === "owner" && (
                        <Link
                          className="link"
                          prefetch={false}
                          href={"/workspace/billing/" + w.id}
                          onNavigate={go}
                          onClick={() => hide("usage")}
                        >
                          Open Billing
                        </Link>
                      )}
                    </p>
                  </div>
                  <div className="stack tight">
                    <h3>Recent runs</h3>
                    {overview.runs.length ? (
                      <ul className="divided">
                        {overview.runs.map((r) => (
                          <li key={r.id} className="row between flex-nowrap!">
                            <span className="min-w-0 text-sm">
                              {r.text}
                              <small className="meta">{when(r.at)}</small>
                            </span>
                            <Pill state={r.state} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>Scans, plans and drafts will be listed here.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </>
        )}
        {inbox && w && (
          <>
            <button
              type="button"
              className="bar-button"
              popoverTarget="alerts"
              aria-label={"Notices, " + inbox.unread + " new"}
            >
              <Bell aria-hidden />
              {inbox.unread > 0 && <b>{inbox.unread}</b>}
            </button>
            <div {...panel("alerts")}>
              {shown === "alerts" && (
                <>
                  <div className="row between">
                    <h2>Notices</h2>
                    {inbox.unread > 0 && (
                      <Button variant="outline" size="sm" onClick={readAll}>
                        Mark all as read
                      </Button>
                    )}
                  </div>
                  {failed && (
                    <p role="alert" className="banner bad">
                      {failed}
                    </p>
                  )}
                  {inbox.items.length ? (
                    <ul className="divided">
                      {inbox.items.slice(0, 5).map((n) => (
                        <li key={n.id} className="text-sm">
                          <b className={n.read ? "font-medium" : ""}>
                            {n.read ? "" : "New: "}
                            {noticeText[n.kind] ?? "Update"}
                          </b>
                          <span className="block">{readable(n.title)}</span>
                          <small className="meta">{when(n.at)}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>Reviews, deliveries and reports will show up here.</p>
                  )}
                  <Link
                    className="link text-sm"
                    prefetch={false}
                    href="/workspace#notices"
                    onNavigate={go}
                    onClick={() => hide("alerts")}
                  >
                    See all and set email preferences
                  </Link>
                </>
              )}
            </div>
          </>
        )}
        <Link
          className="bar-button"
          prefetch={false}
          href="/support"
          aria-label="Help"
          title="Help"
          onNavigate={go}
        >
          <CircleHelp aria-hidden />
        </Link>
      </div>
      {w && open && (
        <dialog
          ref={dialog}
          className="palette"
          aria-label="Search"
          onClose={() => setOpen(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <Palette
            wid={w.id}
            writes={writes}
            reviewer={w.role === "reviewer"}
            pages={pages}
            leave={leave}
            close={() => dialog.current?.close()}
          />
        </dialog>
      )}
    </section>
  );
}
function Palette({
  wid,
  writes,
  reviewer,
  pages,
  leave,
  close,
}: {
  wid: string;
  writes: boolean;
  reviewer: boolean;
  pages: Page[];
  leave: () => boolean;
  close: () => void;
}) {
  const router = useRouter();
  const [text, setText] = useState(""),
    [found, setFound] = useState<{ q: string; rows: Found[] }>({
      q: "",
      rows: [],
    }),
    [message, notify] = useState(""),
    [active, setActive] = useState(0);
  const q = text.trim();
  useEffect(() => {
    setActive(0);
    notify("");
    if (q.length < 2 || q.length > 80) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      request<Found[]>(
        "/v1/workspaces/" + wid + "/search?q=" + encodeURIComponent(q),
        undefined,
        undefined,
        controller.signal,
      )
        .then((rows) => setFound({ q, rows }))
        .catch((e) => {
          if (!controller.signal.aborted) notify(e.message);
        });
    }, 200);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [q, wid]);
  const places: Page[] = [
    { label: "Home", href: "/workspace", icon: House },
    ...pages,
    { label: "Settings", href: "/workspace/settings", icon: Settings },
  ];
  const root = (key: string) => "/workspace/" + key + "/" + wid;
  const rows = q.length > 1 && found.q === q ? found.rows : [];
  const plan: Choice[] =
    writes && q
      ? [
          {
            key: "plan",
            label: "Plan four weeks from this",
            note: q,
            icon: Compass,
            href: root("plan") + "?command=" + encodeURIComponent(q),
          },
        ]
      : [];
  const matches: Choice[] = [
    ...places
      .filter((p) => p.label.toLowerCase().includes(q.toLowerCase()))
      .map((p) => ({ ...p, key: p.href })),
    ...rows.map((r) => ({
      key: r.kind + r.id,
      label: r.title,
      note:
        r.kind === "campaign"
          ? "Campaign" + (r.note ? ", from " + readable(r.note) : "")
          : r.kind === "post"
            ? r.note + " post"
            : "Idea",
      channel: r.kind === "post" ? r.note : undefined,
      icon: r.kind === "campaign" ? PenLine : Lightbulb,
      href:
        r.kind === "campaign"
          ? root("plan") + "?campaign=" + r.id
          : r.kind === "post"
            ? root(reviewer ? "portal" : "reviews") + "?item=" + r.id
            : root("ideas") + "?idea=" + r.id,
    })),
  ];
  // A sentence is a brief. A word or two is a search.
  const choices =
    q.split(/\s+/).length > 3 ? [...plan, ...matches] : [...matches, ...plan];
  const index = Math.min(active, choices.length - 1);
  function choose(c?: Choice) {
    if (!c || !leave()) return;
    close();
    router.push(c.href);
  }
  function press(e: Press) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = choices.length;
      if (!n) return;
      const next = (index + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setActive(next);
      document
        .getElementById("choice-" + next)
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(choices[index]);
    }
  }
  return (
    <>
      <div className="palette-input">
        <Search aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-label="Search or type a command"
          aria-expanded={choices.length > 0}
          aria-controls="choices"
          aria-activedescendant={choices.length ? "choice-" + index : undefined}
          autoComplete="off"
          maxLength={600}
          placeholder={
            writes
              ? "Two Facebook posts about driveway cleaning"
              : "Post title, channel or page"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={press}
        />
        <Button variant="ghost" size="sm" onClick={close}>
          Close
        </Button>
      </div>
      {message && (
        <p role="alert" className="banner bad m-2!">
          {message}
        </p>
      )}
      <div id="choices" role="listbox" aria-label="Results">
        {choices.map((c, i) => (
          <div
            key={c.key}
            id={"choice-" + i}
            role="option"
            aria-selected={i === index}
            className="item"
            onPointerMove={() => setActive(i)}
            onClick={() => choose(c)}
          >
            {c.channel ? (
              <ChannelIcon name={c.channel} />
            ) : (
              c.icon && <c.icon aria-hidden />
            )}
            <span>
              <b>{c.label}</b>
              {c.note && <small>{c.note}</small>}
            </span>
          </div>
        ))}
      </div>
      {!choices.length && (
        <p className="p-4 text-sm" role="status">
          Nothing matches. Try a post title or a channel name.
        </p>
      )}
    </>
  );
}
