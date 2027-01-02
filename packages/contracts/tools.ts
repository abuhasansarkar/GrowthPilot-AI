import { z } from "zod";
import type { Plan, State } from "./billing";
export const stages = ["new", "planned", "done"] as const;
export type Stage = (typeof stages)[number];
export const stageNames: Record<Stage, string> = {
  new: "New",
  planned: "Planned",
  done: "Done",
};
const tag = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(24)
  .regex(/^[^,\p{Cc}]+$/u);
const fields = {
  title: z.string().trim().min(1).max(160),
  note: z.string().trim().max(2000),
  tags: z
    .array(tag)
    .max(8)
    .transform((t) => [...new Set(t)]),
};
const change = { id: z.uuid(), revision: z.int().positive() };
export const ideaCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    ...fields,
    source: z
      .url({ protocol: /^https$/ })
      .max(1024)
      .optional(),
  }),
  z.strictObject({ action: z.literal("edit"), ...change, ...fields }),
  z.strictObject({
    action: z.literal("move"),
    ...change,
    stage: z.enum(stages),
  }),
  z.strictObject({ action: z.literal("delete"), ...change }),
]);
export type IdeaCommand = z.infer<typeof ideaCommand>;
export type Idea = {
  id: string;
  title: string;
  note: string;
  tags: string[];
  stage: Stage;
  source: string | null;
  by: string;
  revision: number;
  updated_at: string;
};
export const splitTags = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  ),
];
// How long a workspace can still be changed, for everybody who works in it.
export type PlanState = {
  name: Plan;
  status: State["status"];
  ends: string;
  // Days that are left, rounded up.
  days: number;
  readonly: boolean;
  // There was no plan and no trial here yet.
  unstarted: boolean;
  // It goes on by itself. Only the owner knows.
  renews: boolean | null;
};
export type Overview = {
  plan: PlanState;
  credits: { used: number; limit: number; plan: string } | null;
  // Leads with the last seven days, or null when this role cannot read them.
  leads: number | null;
  awaiting: number;
  // People who asked for a quote and have no answer yet. Only the owner knows.
  waiting: number | null;
  last: { id: string; title: string; channel: string; at: string } | null;
  issues: { text: string; href: string }[];
  channels: {
    name: string;
    state: "connected" | "reconnect" | "off";
    demo: boolean;
  }[];
  runs: { id: string; text: string; state: string; at: string }[];
};
export type Found = {
  kind: "campaign" | "post" | "idea";
  id: string;
  title: string;
  note: string;
};
export const groups = {
  access: "Team and settings",
  content: "Content",
  approval: "Approvals",
  delivery: "Delivery and channels",
  billing: "Billing and data",
  growth: "Sales and strategy",
} as const;
export type Group = keyof typeof groups;
// Recorded names start with one of these. The log and its filter share the list.
export const prefixes: Record<Group, string[]> = {
  access: [
    "create",
    "invite",
    "accept",
    "role",
    "remove",
    "transfer",
    "cancel",
    "leave",
    "profile",
  ],
  content: [
    "site_",
    "crawl_",
    "manual_",
    "fact_",
    "seo_",
    "campaign_",
    "studio_",
    "photo_",
    "planner_",
    "idea_",
  ],
  approval: ["review_", "automation_", "reconcile", "rule_"],
  delivery: [
    "calendar_",
    "facebook_",
    "wordpress_",
    "shopify_",
    "webflow_",
    "ghost_",
    "wix_",
    "channel_",
    "instagram_",
    "linkedin_",
    "google_",
    "threads_",
    "pinterest_",
    "search_",
    "event_",
  ],
  billing: ["billing_", "insights_"],
  growth: [
    "strategy_",
    "task_",
    "economics_",
    "ads_",
    "report_",
    "sales_",
    "outcomes_",
    "journey_",
    "lead_",
    "ask_",
    "news_",
  ],
};
const names: Record<string, string> = {
  create: "Created the workspace",
  accept: "Joined the workspace",
  remove: "Removed a member",
  cancel: "Cancelled an invitation",
  transfer: "Transferred ownership",
  leave: "Left the workspace",
  profile: "Changed the business profile",
  crawl_consent: "Started a website scan",
  site_registered: "Added a website",
  site_verified: "Verified a website",
  manual_source: "Added a manual source",
  billing_export: "Exported the workspace",
  insights_export: "Exported Insights",
  idea_create: "Added an idea",
  idea_edit: "Edited an idea",
  idea_move: "Moved an idea",
  idea_delete: "Deleted an idea",
  photo_post: "Made posts from photos of a job",
  lead_form: "Changed the quote form",
  lead_replace: "Replaced the address of the quote form",
  lead_move: "Updated a quote request",
  lead_customer: "Added a quote request to Sales CRM",
  lead_erase: "Erased the details of a quote request",
  lead_add: "Added a call or visit",
  lead_export: "Downloaded quote requests",
  ask_setup: "Changed the review link or message",
  ask_ask: "Asked a customer for a review",
  ask_remind: "Reminded a customer about a review",
  ask_undo: "Took back a review request",
  news_setup: "Changed the sender of customer emails",
  news_agree: "Recorded that a customer agreed to emails",
  news_withdraw: "Took a customer off the email list",
  news_save: "Saved an email to customers",
  news_delete: "Deleted an email draft",
  news_test: "Sent a test of a customer email",
  news_send: "Sent an email to customers",
  news_resume: "Continued an email to customers",
  news_cancel: "Stopped an email to customers",
  ask_answer: "Answered a Google review",
  ask_answer_removed: "Removed an answer to a Google review",
  site_verification_failed: "Website verification failed",
  fact_approve: "Approved a brand fact",
  fact_edit: "Edited a brand fact",
  fact_reject: "Rejected a brand fact",
  fact_lock: "Locked a brand fact",
  fact_unlock: "Unlocked a brand fact",
  fact_restore: "Restored a brand fact",
  seo_ignore: "Ignored an SEO finding",
  seo_restore: "Restored an SEO finding",
  seo_references: "Changed competitor references",
  campaign_save: "Saved a campaign brief",
  campaign_compile: "Built a campaign plan",
  campaign_edit: "Edited a campaign plan",
  campaign_regenerate: "Regenerated a campaign week",
  campaign_duplicate: "Duplicated a campaign",
  campaign_cancel: "Cancelled a campaign",
  campaign_undo: "Undid a campaign change",
  studio_revision: "Saved a draft version",
  studio_upload: "Uploaded an image",
  review_approve: "Approved a post",
  review_changes_requested: "Asked for changes to a post",
  review_reject: "Rejected a post",
  review_revoke: "Withdrew an approval",
  review_comment: "Commented on a post",
  review_resolve: "Resolved a comment",
  review_handed_over: "Gave a post to another reviewer",
  rule_run: "The weekly rule ran",
  automation_rule: "Created a weekly rule",
  automation_rule_run: "Ran the weekly rule",
  "automation_rule_state:revoked": "Turned off the weekly rule",
  automation_batch: "Scheduled a batch",
  "automation_batch_state:active": "Resumed a batch",
  "automation_batch_state:paused": "Paused a batch",
  reconcile_release: "Released a stuck delivery",
  reconcile_not_sent: "Recorded that a post was not sent",
  reconcile_sent: "Recorded that a post was sent",
  automation_reviewer: "Changed the default reviewer",
  calendar_scheduled: "Scheduled a post",
  calendar_moved: "Moved a scheduled post",
  calendar_cancel: "Cancelled a scheduled post",
  calendar_confirm_time: "Confirmed a posting time",
  calendar_pause: "Paused all deliveries",
  calendar_resume: "Resumed deliveries",
  wordpress_connect: "Connected WordPress",
  shopify_connect: "Connected Shopify",
  webflow_connect: "Connected Webflow",
  ghost_connect: "Connected Ghost",
  wix_connect: "Connected Wix",
  wordpress_disconnect: "Disconnected the website",
  channel_start: "Started connecting a channel",
  channel_callback: "Returned from a channel sign-in",
  channel_connect: "Connected a channel",
  channel_select: "Chose the account of a channel",
  channel_check: "Checked a channel",
  channel_disconnect: "Disconnected a channel",
  channel_receipt_checked: "Checked a published post",
  facebook_start: "Started connecting Facebook",
  facebook_callback: "Returned from Facebook sign-in",
  facebook_select: "Connected a Facebook Page",
  facebook_health: "Checked the Facebook connection",
  facebook_disconnect: "Disconnected Facebook",
  facebook_revoke: "Revoked Facebook access",
  search_start: "Started connecting Search Console",
  search_callback: "Returned from Google sign-in",
  search_select: "Connected Search Console",
  search_disconnect: "Disconnected Search Console",
  billing_checkout: "Started a checkout",
  billing_start: "Ended the trial and started the plan",
  billing_confirm: "Changed the plan",
  billing_cancel: "Cancelled the plan",
  billing_delete: "Requested deletion",
  billing_keep: "Withdrew the deletion request",
  billing_support: "Created a support summary",
  event_key_show: "Viewed the form link and signing key",
  event_key_replace: "Replaced the website signing key",
  strategy_position: "Changed the positioning",
  strategy_budget: "Saved a marketing budget",
  strategy_review: "Saved a quarter review",
  strategy_audience: "Saved an audience profile",
  strategy_audience_archive: "Archived an audience profile",
  strategy_goal: "Set a goal",
  strategy_goal_close: "Closed a goal",
  strategy_experiment: "Planned a test",
  strategy_experiment_close: "Closed a test",
  strategy_decide: "Decided a recommendation",
  strategy_outcome: "Recorded the result of a decision",
  strategy_score: "Rated a recommendation",
  strategy_briefing: "Changed the weekly brief",
  strategy_brief_created: "The weekly brief was created",
  strategy_advise: "Asked AI to explain the desk",
  task_create: "Assigned a task",
  task_move: "Moved a task",
  task_finish: "Finished a task",
  task_reopen: "Reopened a task",
  economics_import: "Imported ad costs",
  ads_save: "Saved an ad preview",
  ads_approve: "Approved an ad preview",
  ads_withdraw: "Withdrew an ad approval",
  ads_archive: "Archived an ad preview",
  report_brand: "Changed the report brand",
  report_logo: "Changed the report logo",
  report_create: "Created a client report",
  report_publish: "Published a client report",
  report_withdraw: "Withdrew a client report",
  report_share: "Created a report link",
  report_revoke: "Turned off a report link",
  report_mail_save: "Changed the weekly client email",
  report_mail_now: "Sent the client report now",
  outcomes_saved: "Saved monthly figures",
};
export function describe(action: string) {
  if (names[action]) return names[action];
  const [name, detail] = action.split(":");
  if (name === "invite") return "Invited a new " + detail;
  if (name === "role") return "Changed a role to " + detail;
  const demo = action.match(/^([a-z]+)_demo_([a-z]+)$/);
  if (demo)
    return (
      ({
        connect: "Connected",
        publish: "Posted to",
        verify: "Checked",
        revoke: "Disconnected",
      }[demo[2]!] ?? "Changed") +
      " the " +
      (demo[1] === "linkedin"
        ? "LinkedIn"
        : demo[1]![0]!.toUpperCase() + demo[1]!.slice(1)) +
      " demo"
    );
  const text = action.replace(":", ": ").replaceAll("_", " ");
  return text[0]!.toUpperCase() + text.slice(1);
}
export type Activity = {
  items: { id: string; action: string; by: string; at: string }[];
  nextCursor: string | null;
};
