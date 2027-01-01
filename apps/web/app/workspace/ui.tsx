import type { ReactNode } from "react";
import { clock, monthName, when } from "../../../../packages/ui/lib/when";
export { clock, monthName, when };
// Stored labels keep ISO dates. People read them as Mon, Dec 28.
export const readable = (text: string) =>
  text.replace(/\b\d{4}-\d\d-\d\d\b/g, (date) => when(date));
// After approval the delivery, or else the calendar entry, says more than the decision.
export function progress(r: {
  state: string;
  delivery: { status: string } | null;
  schedule?: { status: string } | null;
}) {
  if (r.state !== "approved") return r.state;
  const sent = r.delivery?.status ?? "draft",
    planned = r.schedule?.status ?? "cancelled";
  if (!["draft", "paused"].includes(sent)) return sent;
  if (planned !== "cancelled") return planned;
  return sent === "paused" ? sent : r.state;
}
import {
  Camera,
  CircleAlert,
  CircleCheck,
  Clock3,
  Inbox,
  type LucideIcon,
} from "lucide-react";
const marks: Record<string, [string, ReactNode]> = {
  WordPress: ["#1f6f93", "W"],
  Facebook: ["#1763cf", "f"],
  Instagram: ["#b92d78", <Camera key="camera" />],
  LinkedIn: ["#0a62b8", "in"],
  "Google Business": ["#2b6d43", "G"],
  Threads: ["#1b1b1b", "@"],
  Pinterest: ["#b80d23", "P"],
};
export function ChannelIcon({
  name,
  small,
}: {
  name: string;
  small?: boolean;
}) {
  const [background, mark] = marks[name.replace(" Page", "")] ?? [
    "#46555a",
    name.slice(0, 1),
  ];
  return (
    <span
      aria-hidden
      className={"channel-icon" + (small ? " small" : "")}
      style={{ background }}
      data-mark={typeof mark === "string" ? mark : undefined}
    >
      {typeof mark !== "string" && mark}
    </span>
  );
}
type Tone = "good" | "warn" | "bad" | "info" | "plain";
const states: Record<string, [string, Tone]> = {
  in_review: ["In review", "info"],
  changes_requested: ["Changes requested", "warn"],
  approved: ["Approved", "good"],
  rejected: ["Rejected", "bad"],
  revoked: ["Approval revoked", "plain"],
  superseded: ["Superseded", "plain"],
  waiting_approval: ["Confirm time", "warn"],
  waiting_dependency: ["Waiting for article", "info"],
  scheduled: ["Scheduled", "good"],
  sending: ["Sending", "info"],
  confirmed: ["Delivered", "good"],
  resolved: ["Resolved", "plain"],
  failed: ["Failed", "bad"],
  uncertain: ["Check result", "warn"],
  blocked: ["Blocked", "bad"],
  cancelled: ["Cancelled", "plain"],
  published: ["Published", "good"],
  draft: ["Draft", "plain"],
  paused: ["Paused", "warn"],
  conflict: ["Conflict", "bad"],
  active: ["Active", "good"],
  trial: ["Trial", "info"],
  grace: ["Payment due", "warn"],
  refunded: ["Refunded", "plain"],
  pending: ["Needs review", "warn"],
  completed: ["Completed", "good"],
  partial: ["Partly completed", "warn"],
  queued: ["Queued", "info"],
  running: ["Running", "info"],
};
export const stateName = (state: string) =>
  states[state]?.[0] ??
  state.slice(0, 1).toUpperCase() + state.slice(1).replaceAll("_", " ");
export function Pill({
  state,
  tone,
  children,
}: {
  state?: string;
  tone?: Tone;
  children?: ReactNode;
}) {
  const kind = tone ?? (state && states[state]?.[1]) ?? "plain";
  const Icon =
    kind === "good"
      ? CircleCheck
      : kind === "bad" || kind === "warn"
        ? CircleAlert
        : kind === "info"
          ? Clock3
          : null;
  return (
    <span className={"pill " + kind}>
      {Icon && <Icon aria-hidden />}
      {children ?? stateName(state ?? "")}
    </span>
  );
}
export function PageHead({
  over,
  title,
  children,
  actions,
}: {
  over?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {over && <p className="over">{over}</p>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
export function Empty({
  title,
  icon: Icon = Inbox,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon aria-hidden />
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="loading" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
export const place = (timezone: string) =>
  timezone.split("/").at(-1)!.replaceAll("_", " ");
export const zone = (timezone: string) =>
  timezone === "UTC" ? "UTC" : place(timezone) + " time";

// Below 1080px the detail sits under the list, so a choice has to bring it into view.
export function reveal() {
  if (window.matchMedia("(min-width: 1080px)").matches) return;
  requestAnimationFrame(() =>
    document.getElementById("detail")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    }),
  );
}
