// Fixed names only. A request path must never become a stored key.
export const errorAreas = [
  "readiness",
  "auth",
  "outcomes",
  "workspace",
  "other",
] as const;
type Area = (typeof errorAreas)[number];
export function errorArea(path: string): Area {
  if (path === "/ready" || path === "/health") return "readiness";
  if (path.startsWith("/api/auth/")) return "auth";
  if (/^\/v1\/workspaces\/[^/]+\/outcomes\/?$/.test(path)) return "outcomes";
  if (path === "/v1/workspaces" || path.startsWith("/v1/workspaces/"))
    return "workspace";
  return "other";
}
export function errorSummary(sum: (key: string) => number) {
  const counts = errorAreas.map((k) => [k, sum("errors:" + k)] as const);
  const classified = counts.reduce((total, [, count]) => total + count, 0);
  return {
    ...Object.fromEntries(counts),
    unclassified: Math.max(0, sum("errors") - classified),
  };
}
