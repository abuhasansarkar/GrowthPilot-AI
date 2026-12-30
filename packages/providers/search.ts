import { createHash } from "node:crypto";
import { z } from "zod";
import { day } from "../contracts/planner";
import { wall } from "../contracts/calendar";
// Verified against Google documentation on 2026-12-25. See docs/providers.md.
export const scope = "https://www.googleapis.com/auth/webmasters.readonly";
const api = "https://www.googleapis.com/webmasters/v3/";
// Open to every workspace only after Google has verified the app.
export const searchAllowed = (workspace: string) =>
  (process.env.APP_ENV !== "local" && process.env.GSC_LIVE === "true") ||
  process.env.GSC_TEST_WORKSPACE === workspace;
export class SearchError extends Error {
  constructor(
    public kind: "revoked" | "limited" | "temporary",
    message: string,
  ) {
    super(message);
  }
}
export type Metric = {
  key: string;
  clicks: number;
  impressions: number;
  position: number;
};
export type Source = {
  // One row per day that has final data. Days without data are missing.
  days: (from: string, to: string) => Promise<Metric[]>;
  rows: (date: string, grain: "page" | "query") => Promise<Metric[]>;
};
export const rowLimit = 500;
// Search Console dates use Pacific time.
export const searchToday = (now = Date.now()) =>
  wall(now, "America/Los_Angeles").slice(0, 10);
export function classify(status: number, reason: string) {
  if (
    status === 429 ||
    /rateLimit|quota/i.test(reason) // Google also reports limits as 403.
  )
    return new SearchError("limited", "Google limited requests.");
  if (status === 401 || reason === "invalid_grant")
    return new SearchError(
      "revoked",
      "Search Console access expired or was revoked. Reconnect.",
    );
  if (status === 403 || status === 404)
    return new SearchError(
      "revoked",
      "This account can no longer read the property. Reconnect.",
    );
  return new SearchError("temporary", "Google is unavailable.");
}
async function call(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<unknown> {
  let response: Response;
  let data: unknown;
  try {
    const limit = AbortSignal.timeout(10000);
    response = await fetch(url, {
      ...init,
      redirect: "error",
      signal: signal ? AbortSignal.any([limit, signal]) : limit,
    });
    data = await response.json();
  } catch {
    throw new SearchError("temporary", "Google is unavailable.");
  }
  if (response.ok) return data;
  const error = z
    .object({
      error: z.union([
        z.string(),
        z.object({
          errors: z.array(z.object({ reason: z.string() })).optional(),
          status: z.string().optional(),
        }),
      ]),
    })
    .safeParse(data).data?.error;
  throw classify(
    response.status,
    typeof error === "string"
      ? error
      : (error?.errors?.[0]?.reason ?? error?.status ?? ""),
  );
}
const token = (fields: Record<string, string>, signal?: AbortSignal) =>
  call(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID ?? "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        ...fields,
      }),
    },
    signal,
  );
export const challenge = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");
export async function exchange(
  code: string,
  redirect_uri: string,
  code_verifier: string,
) {
  const result = z
    .object({
      access_token: z.string(),
      refresh_token: z.string(),
      scope: z.string(),
    })
    .safeParse(
      await token({
        grant_type: "authorization_code",
        code,
        redirect_uri,
        code_verifier,
      }),
    );
  if (!result.success || !result.data.scope.split(" ").includes(scope))
    throw new SearchError("revoked", "Allow read access to Search Console.");
  return {
    refresh: result.data.refresh_token,
    properties: await properties(result.data.access_token),
  };
}
async function properties(access: string) {
  const { siteEntry } = z
    .object({
      siteEntry: z
        .array(z.object({ siteUrl: z.string(), permissionLevel: z.string() }))
        .default([]),
    })
    .parse(
      await call(api + "sites", {
        headers: { Authorization: "Bearer " + access },
      }),
    );
  return siteEntry
    .filter((s) => s.permissionLevel !== "siteUnverifiedUser")
    .map((s) => s.siteUrl);
}
// Only offer a property that covers a website verified in this workspace.
export function covers(property: string, site: string) {
  const { hostname, href } = new URL(site);
  if (property.startsWith("sc-domain:")) {
    const domain = property.slice(10);
    return hostname === domain || hostname.endsWith("." + domain);
  }
  return href.startsWith(property);
}
const result = z.object({
  rows: z
    .array(
      z.object({
        keys: z.array(z.string()).min(1),
        clicks: z.number().nonnegative(),
        impressions: z.number().nonnegative(),
        position: z.number(),
      }),
    )
    .default([]),
});
export async function google(
  property: string,
  refresh: string,
  signal: AbortSignal,
): Promise<Source> {
  const { access_token } = z
    .object({ access_token: z.string() })
    .parse(
      await token(
        { grant_type: "refresh_token", refresh_token: refresh },
        signal,
      ),
    );
  const query = async (body: object) =>
    result
      .parse(
        await call(
          api +
            "sites/" +
            encodeURIComponent(property) +
            "/searchAnalytics/query",
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + access_token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ type: "web", dataState: "final", ...body }),
          },
          signal,
        ),
      )
      .rows.map((r) => ({
        key: r.keys[0]!,
        clicks: Math.round(r.clicks),
        impressions: Math.round(r.impressions),
        position: r.position,
      }));
  return {
    days: (startDate, endDate) =>
      query({ startDate, endDate, dimensions: ["date"] }),
    rows: (date, grain) =>
      query({
        startDate: date,
        endDate: date,
        dimensions: [grain],
        rowLimit,
      }),
  };
}
export const demoProperties = [
  "https://harbor-wash.test/",
  "sc-domain:north-studio.test",
];
// Twenty impressions and one click each day, final after two days.
export function simulated(property: string, now = Date.now()): Source {
  const last = day(searchToday(now), -2);
  const site = property.startsWith("sc-domain:")
    ? "https://" + property.slice(10) + "/"
    : property;
  return {
    days: async (from, to) => {
      const rows: Metric[] = [];
      for (let d = from; d <= to && d <= last; d = day(d, 1))
        rows.push({ key: d, clicks: 1, impressions: 20, position: 8 });
      return rows;
    },
    // Fewer than the totals, like the real service.
    rows: async (_, grain) =>
      grain === "page"
        ? [
            {
              key: site + "driveways",
              clicks: 1,
              impressions: 12,
              position: 6,
            },
            { key: site, clicks: 0, impressions: 8, position: 11 },
          ]
        : [
            {
              key: "driveway cleaning",
              clicks: 1,
              impressions: 9,
              position: 5,
            },
            {
              key: "driveway cleaning cost",
              clicks: 0,
              impressions: 4,
              position: 14,
            },
          ],
  };
}
