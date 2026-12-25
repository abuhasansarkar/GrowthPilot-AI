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
) {
  return [
    ...(requests && errors / requests > 0.02 ? ["high_5xx"] : []),
    ...(auth >= 5 ? ["auth_failures"] : []),
    ...(lag > 120 ? ["queue_lag"] : []),
    ...(uncertain ? ["uncertain_delivery"] : []),
  ];
}
