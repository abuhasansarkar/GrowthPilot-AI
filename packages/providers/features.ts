import type { Features } from "../contracts/features";
// Which automation parts this server offers. Pages hide the others, so nobody
// meets a part that is not there.
type Env = Record<string, string | undefined>;
// Fictional customers, a local inbox and a built-in receiver. Never on a server.
export const rehearsal = (env: Env = process.env) =>
  env.APP_ENV === "local" &&
  env.DEMO_ENABLED === "true" &&
  env.LIVE_PUBLISH_ENABLED !== "true";
export function features(env: Env = process.env): Features {
  const demo = rehearsal(env),
    real = env.DEMO_ENABLED !== "true",
    followups = demo || (real && env.FOLLOWUP_LIVE === "true");
  return {
    followups,
    // Its contacts only come from follow-ups.
    crm: demo || (followups && env.CRM_LIVE === "true"),
    // Totals of this workspace. They reach nobody outside.
    reports: demo || real,
    inbox: demo,
    pilot: demo,
  };
}
