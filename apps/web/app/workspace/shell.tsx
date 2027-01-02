"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  Lightbulb,
  Mail,
  Navigation,
  House,
  Compass,
  PenLine,
  CircleCheckBig,
  CalendarDays,
  Handshake,
  Zap,
  MessageSquareText,
  MessageSquareQuote,
  Camera,
  Star,
  ChartColumn,
  BookOpenCheck,
  CreditCard,
  Settings,
  BriefcaseBusiness,
  Target,
  ListTodo,
  FileChartColumn,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Summary, Detail } from "../../../../packages/contracts/access";
import type { Inbox } from "../../../../packages/contracts/agency";
import type { Overview } from "../../../../packages/contracts/tools";
import { when } from "../../../../packages/ui/lib/when";
import { passing, request } from "../request";
import { sessionOver, watchSession, watchTyping } from "../session";
import { Bar } from "./bar";
import { PlanBanner } from "./plan-banner";
const path = "/v1/workspaces";
const everyone = ["owner", "editor", "reviewer", "viewer"];
type Section = [string, string, LucideIcon, string[]];
const groups: [string, Section[]][] = [
  [
    "Lead",
    [
      ["cmo", "CMO desk", Target, ["owner"]],
      ["tasks", "Tasks", ListTodo, ["owner", "editor"]],
    ],
  ],
  [
    "Create",
    [
      ["ideas", "Ideas", Lightbulb, ["owner", "editor"]],
      ["photo-post", "Photo to post", Camera, ["owner", "editor"]],
      ["plan", "Planner", Compass, ["owner", "editor"]],
      ["studio", "Content Studio", PenLine, ["owner", "editor"]],
    ],
  ],
  [
    "Publish",
    [
      ["reviews", "Approvals", CircleCheckBig, ["owner", "editor", "reviewer"]],
      ["calendar", "Calendar", CalendarDays, ["owner", "editor", "reviewer"]],
      ["portal", "Client portal", Handshake, ["owner", "reviewer"]],
      ["automation", "Automation", Zap, ["owner"]],
      ["inbox", "Inbox", MessageSquareText, ["owner", "editor"]],
    ],
  ],
  [
    "Grow",
    [
      ["leads", "Quote requests", MessageSquareQuote, ["owner"]],
      ["reputation", "Google reviews", Star, ["owner"]],
      ["customer-mail", "Customer emails", Mail, ["owner"]],
      ["insights", "Insights", ChartColumn, ["owner", "editor", "viewer"]],
      [
        "client-reports",
        "Client reports",
        FileChartColumn,
        ["owner", "reviewer", "viewer"],
      ],
      ["brand", "Brand Hub", BookOpenCheck, everyone],
    ],
  ],
];
const billing: Section = ["billing", "Billing", CreditCard, ["owner"]];
const sections = [...groups.flatMap(([, items]) => items), billing];
export type User = {
  id: string;
  email: string;
  mfa: boolean;
  mfaReminder: boolean;
  google: boolean;
};
type State = {
  user: User;
  list: Summary[];
  current?: Detail;
  busy: boolean;
  error: string;
  refresh: (selected?: string) => Promise<void>;
  setBusy: (busy: boolean) => void;
  setError: (message: string) => void;
  inbox?: Inbox;
  setInbox: (inbox?: Inbox) => void;
  overview?: Overview;
  // A screen with unsaved edits stores its question here.
  guard: RefObject<string>;
};
const Context = createContext<State | null>(null);
export function useShell() {
  const state = useContext(Context);
  if (!state) throw Error("Shell is missing");
  return state;
}
// Recorded times are shown in the time zone of the workspace.
export function useWhen() {
  const timezone = useShell().current?.timezone;
  return (value: string | Date) => when(value, timezone);
}
export function useGuard(active: boolean, question: string) {
  const { guard } = useShell();
  useEffect(() => {
    guard.current = active ? question : "";
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    if (active) addEventListener("beforeunload", warn);
    return () => {
      guard.current = "";
      removeEventListener("beforeunload", warn);
    };
  }, [active, question, guard]);
}
// Shows in the tab how much waits, also while another tab is open.
function TabCount({ count }: { count: number }) {
  useEffect(() => {
    const show = () => {
      const plain = document.title.replace(/^\(\d+\) /, ""),
        next = (count ? "(" + count + ") " : "") + plain;
      if (document.title !== next) document.title = next;
    };
    show();
    // The title changes after the page, so it is watched.
    const watch = new MutationObserver(show);
    watch.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => watch.disconnect();
  }, [count]);
  return null;
}
function ConnectionStatus() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? (
    <p role="status" className="banner bad mx-4 my-2">
      <strong>You’re offline.</strong> Keep this tab open. Check your changes
      before saving again once connected.
    </p>
  ) : null;
}
// The sign-in ended while somebody wrote. The page stays until the text is safe.
function SignedOut() {
  const [over, setOver] = useState(false);
  useEffect(watchTyping, []);
  useEffect(() => watchSession(() => setOver(sessionOver())), []);
  return over ? (
    <p role="status" className="banner bad mx-4 my-2">
      <strong>You have been signed out.</strong> Your text is still here.{" "}
      <a
        href="/account"
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline"
      >
        Sign in again in a new tab
      </a>
      , then come back and save it.
    </p>
  ) : null;
}
export function Shell({
  user,
  children,
  localInbox,
}: {
  user: User;
  children: ReactNode;
  localInbox: boolean;
}) {
  const params = useParams<{ wid?: string }>(),
    pathname = usePathname(),
    router = useRouter();
  const [list, setList] = useState<Summary[]>([]),
    [current, setCurrent] = useState<Detail>(),
    [active, setActive] = useState(params.wid ?? ""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false),
    [compact, setCompact] = useState(false),
    [inbox, setInbox] = useState<Inbox>(),
    [overview, setOverview] = useState<Overview>();
  const menu = useRef<HTMLButtonElement>(null),
    rail = useRef<HTMLElement>(null);
  const railKey = "workspace-sidebar:" + user.id;
  useEffect(() => {
    try {
      setCompact(localStorage.getItem(railKey) === "compact");
    } catch {
      /* Use the expanded view if preferences are unavailable. */
    }
  }, [railKey]);
  function toggleRail() {
    setCompact(!compact);
    try {
      localStorage.setItem(railKey, compact ? "full" : "compact");
    } catch {
      /* The session still has the new layout. */
    }
  }
  const storage = "workspace:" + user.id;
  const version = useRef(0),
    session = useRef(new AbortController()),
    guard = useRef(""),
    wid = useRef(params.wid),
    shown = useRef("");
  wid.current = params.wid;
  const section = pathname.split("/")[2] ?? "";
  async function refresh(selected?: string) {
    const { signal } = session.current;
    if (signal.aborted) return;
    const epoch = ++version.current;
    // A background check keeps the screen. A new choice clears it.
    if (selected && selected !== shown.current) setCurrent(undefined);
    let wanted = selected ?? shown.current;
    setBusy(true);
    setError("");
    try {
      const rows = await request<Summary[]>(path, undefined, undefined, signal);
      if (epoch !== version.current) return;
      setList(rows);
      const pick = selected || wid.current || localStorage.getItem(storage);
      const row =
        rows.find((r) => r.id === pick) ?? (wid.current ? undefined : rows[0]);
      setActive(row?.id ?? "");
      if (!row || (user.mfaReminder && row.role === "owner")) {
        shown.current = "";
        setCurrent(undefined);
        return;
      }
      wanted = row.id;
      const data = await request<Detail>(
        path + "/" + row.id,
        undefined,
        undefined,
        signal,
      );
      if (epoch !== version.current) return;
      localStorage.setItem(storage, row.id);
      shown.current = row.id;
      setCurrent(data);
    } catch (e) {
      if (epoch !== version.current) return;
      // A computer can wake up before its network. Half filled forms stay.
      if (!passing(e) || wanted !== shown.current) {
        shown.current = "";
        setCurrent(undefined);
      }
      setError((e as Error).message);
    } finally {
      if (epoch === version.current) setBusy(false);
    }
  }
  useEffect(() => {
    void refresh(params.wid);
  }, [params.wid]);
  useEffect(() => {
    const check = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menu.current?.focus();
      }
    };
    const desktop = matchMedia("(min-width: 961px)");
    const resize = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", resize);
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    addEventListener("keydown", close);
    return () => {
      desktop.removeEventListener("change", resize);
      document.body.style.overflow = prior;
      removeEventListener("keydown", close);
    };
  }, [open]);
  const loaded = current?.id === active ? current : undefined;
  const role = loaded?.role;
  useEffect(() => {
    setInbox(undefined);
    setOverview(undefined);
  }, [loaded?.id]);
  // A new page can follow a decision or a paid run, so its counts are read again.
  useEffect(() => {
    if (!loaded) return;
    const controller = new AbortController();
    const read = <T,>(name: string, set: (value: T) => void) =>
      void request<T>(
        path + "/" + loaded.id + name,
        undefined,
        undefined,
        controller.signal,
      )
        .then(set)
        .catch(() => undefined);
    const check = () => {
      if (document.hidden) return;
      read<Overview>("/overview", setOverview);
      if (role !== "viewer") read<Inbox>("/notices", setInbox);
    };
    check();
    const timer = setInterval(check, 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [loaded?.id, role, pathname]);
  // The list of pages is longer than most screens, so the open one is moved into sight.
  useEffect(() => {
    rail.current
      ?.querySelector(':not(.side-foot) > [aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [pathname, role, open]);
  const leave = () => !guard.current || confirm(guard.current);
  function choose(id: string) {
    if (!leave()) return;
    localStorage.setItem(storage, id);
    if (!params.wid) return void refresh(id);
    const next = list.find((w) => w.id === id)!;
    const allowed = sections.some(
      ([key, , , roles]) => key === section && roles.includes(next.role),
    );
    router.push("/workspace" + (allowed ? "/" + section + "/" + id : ""));
  }
  async function signOut() {
    if (session.current.signal.aborted || !leave()) return;
    ++version.current;
    session.current.abort();
    setCurrent(undefined);
    shown.current = "";
    setBusy(true);
    try {
      await request("/api/auth/sign-out", {});
      guard.current = "";
      location.replace("/account");
    } catch (e) {
      session.current = new AbortController();
      await refresh();
      setError((e as Error).message);
    }
  }
  const link = (
    href: string,
    label: string,
    Icon: LucideIcon,
    count = 0,
    meaning = " for you to decide",
  ) => (
    <Link
      key={label}
      title={label}
      href={href}
      prefetch={false}
      aria-current={
        (
          href === "/workspace"
            ? pathname === href
            : pathname === href || pathname.startsWith(href + "/")
        )
          ? "page"
          : undefined
      }
      onClick={() => setOpen(false)}
      onNavigate={(e) => {
        if (!leave()) e.preventDefault();
      }}
    >
      <Icon aria-hidden />
      <span className="nav-name">{label}</span>
      {count > 0 && (
        // A new number is a new element, so it moves once.
        <span key={count} className="count" aria-label={count + meaning}>
          {count}
        </span>
      )}
    </Link>
  );
  const entry = ([key, label, icon, roles]: Section) =>
    (key !== "inbox" || localInbox) && role && roles.includes(role)
      ? link(
          "/workspace/" + key + "/" + active,
          label,
          icon,
          key === "reviews"
            ? overview?.awaiting
            : key === "leads"
              ? (overview?.waiting ?? 0)
              : 0,
          key === "leads" ? " waiting for an answer" : undefined,
        )
      : null;
  return (
    <Context.Provider
      value={{
        user,
        list,
        current: loaded,
        busy,
        error,
        refresh,
        setBusy,
        setError,
        inbox,
        setInbox,
        overview,
        guard,
      }}
    >
      <div className="shell" data-compact={compact}>
        <header className="side">
          <div className="side-top">
            <Link
              href="/workspace"
              prefetch={false}
              className="brandmark"
              aria-label="GrowthPilot"
              onClick={() => setOpen(false)}
              onNavigate={(e) => {
                if (!leave()) e.preventDefault();
              }}
            >
              <span>
                <Navigation aria-hidden fill="currentColor" size={18} />
              </span>
              <b>GrowthPilot</b>
            </Link>
            {list.length > 0 && (
              <label className="gp-switch">
                <span aria-hidden>
                  {Array.from(loaded?.name ?? "")[0]?.toUpperCase() || "…"}
                </span>
                <select
                  title={loaded?.name}
                  aria-label="Active workspace"
                  value={active}
                  disabled={busy && !current}
                  onChange={(e) => {
                    setOpen(false);
                    choose(e.target.value);
                  }}
                >
                  {!active && <option value="">Choose workspace</option>}
                  {list.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="menu-toggle"
              ref={menu}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="navigation"
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
          <nav
            id="navigation"
            ref={rail}
            className="side-nav"
            aria-label="Workspace"
            data-open={open}
          >
            {link("/workspace", "Home", House)}
            {list.filter((w) => w.role === "owner").length > 1 &&
              link("/workspace/portfolio", "Portfolio", BriefcaseBusiness)}
            {groups.map(([name, items]) => {
              const links = items.map(entry).filter(Boolean);
              return links.length ? (
                <div key={name} className="contents">
                  <p>{name}</p>
                  {links}
                </div>
              ) : null;
            })}
            <div className="side-foot">
              {entry(billing)}
              {link("/workspace/settings", "Settings", Settings)}
              <button
                type="button"
                className="signout"
                title="Sign out"
                onClick={signOut}
              >
                <LogOut aria-hidden />
                <span className="nav-name">Sign out</span>
              </button>
              <small title={user.email}>{user.email}</small>
            </div>
          </nav>
        </header>
        <div className="main" inert={open}>
          <Bar
            compact={compact}
            toggleRail={toggleRail}
            pages={sections
              .filter(
                ([key, , , roles]) =>
                  (key !== "inbox" || localInbox) &&
                  role &&
                  roles.includes(role),
              )
              .map(([key, label, icon]) => ({
                label,
                icon,
                href: "/workspace/" + key + "/" + active,
              }))}
            leave={leave}
          />
          <TabCount
            count={(overview?.waiting ?? 0) + (overview?.awaiting ?? 0)}
          />
          <ConnectionStatus />
          <SignedOut />
          {/* The Billing page says the same in more detail. */}
          {loaded && overview && section !== "billing" && (
            <PlanBanner
              plan={overview.plan}
              owner={role === "owner"}
              timezone={loaded.timezone}
              href={"/workspace/billing/" + loaded.id}
            />
          )}
          {children}
        </div>
      </div>
    </Context.Provider>
  );
}
