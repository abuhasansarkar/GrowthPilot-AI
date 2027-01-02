import { statSync } from "node:fs";
export function frozen(workspace: string) {
  try {
    const marker = statSync(".local/outbound.pause", { throwIfNoEntry: false });
    const canary = process.env.OUTBOUND_CANARY;
    return (
      !!marker ||
      process.env.OUTBOUND_PAUSED === "true" ||
      !!(canary && canary !== workspace)
    );
  } catch {
    return true;
  }
}
export function budgetAlert(used: number, limit: number) {
  return used >= limit ? "stop" : used >= limit * 0.8 ? "warning" : "normal";
}
export function alerts(
  requests: number,
  errors: number,
  auth: number,
  lag: number,
  uncertain: number,
  // Seconds the oldest task is late, and the free part of the disk from 0 to 1.
  tasks = 0,
  free = 1,
) {
  return [
    ...(requests && errors / requests > 0.02 ? ["high_5xx"] : []),
    ...(auth >= 5 ? ["auth_failures"] : []),
    ...(lag > 120 ? ["queue_lag"] : []),
    ...(uncertain ? ["uncertain_delivery"] : []),
    ...(tasks > 900 ? ["tasks_late"] : []),
    ...(free < 0.15 ? ["disk_low"] : []),
  ];
}
const meaning: Record<string, string> = {
  high_5xx: "More than 2% of requests failed in the last five minutes.",
  auth_failures: "Many failed sign-ins in the last five minutes.",
  queue_lag: "A scheduled post is more than two minutes late.",
  uncertain_delivery: "A delivery has an unknown result. Check the channel.",
  tasks_late:
    "Automatic work such as emails, rules or reports is more than 15 minutes late. Look at the worker log.",
  disk_low:
    "Less than 15% of the disk is free. A full disk stops the database. Remove old images or add space.",
  worker_missing: "The worker is not running. Nothing is sent or scanned.",
  api_unready: "The API is not ready.",
  database_down: "The database cannot be reached.",
  redis_down: "Redis cannot be reached.",
  backup_late: "The last database backup is too old.",
  offsite_backup_late: "The last copy outside this server is too old.",
};
// Tells once when a problem starts, again every hour, and once when it ends.
export function news(
  seen: Map<string, number>,
  issues: string[],
  now: number,
  every = 3600000,
) {
  const due = issues.filter((i) => now - (seen.get(i) ?? -Infinity) >= every);
  const ended = [...seen.keys()].filter((i) => !issues.includes(i));
  for (const i of ended) seen.delete(i);
  for (const i of due) seen.set(i, now);
  if (!due.length && !ended.length) return;
  const say = (i: string) => i + ": " + (meaning[i] ?? "See the log.");
  return {
    subject: issues.length ? issues.length + " open problem(s)" : "recovered",
    text: [
      ...(due.length ? ["Needs attention", ...due.map(say)] : []),
      ...(ended.length ? ["Recovered", ...ended.map(say)] : []),
      "Time: " + new Date(now).toISOString(),
    ].join("\n"),
  };
}

export async function notifyChanges(
  seen: Map<string, number>,
  issues: string[],
  now: number,
  send: (subject: string, text: string) => Promise<unknown>,
) {
  const next = new Map(seen);
  const item = news(next, issues, now);
  if (!item) return;
  await send("GrowthPilot: " + item.subject, item.text);
  seen.clear();
  for (const [issue, time] of next) seen.set(issue, time);
}
