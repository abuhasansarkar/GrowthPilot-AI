import type { ReactNode } from "react";
import { brands, groundStyle } from "../../../../packages/ui/lib/brands";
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
  CircleAlert,
  CircleCheck,
  Clock3,
  Globe,
  Inbox,
  type LucideIcon,
} from "lucide-react";
// The logo of a channel or website system. The name always stands beside it.
export function ChannelIcon({
  name,
  small,
}: {
  name: string;
  small?: boolean;
}) {
  const brand = brands[name.replace(" Page", "")],
    className = "channel-icon" + (small ? " small" : "");
  if (!brand)
    return (
      <span aria-hidden className={className} data-form="other">
        <Globe />
      </span>
    );
  return (
    <span
      aria-hidden
      className={className}
      data-form={brand.form}
      style={{ background: groundStyle(brand) }}
    >
      <svg viewBox="0 0 24 24" style={{ width: brand.fill * 100 + "%" }}>
        {brand.parts.map(([path, color]) => (
          <path key={color} d={path} fill={color} />
        ))}
      </svg>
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
