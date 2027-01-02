import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import Crm from "../apps/web/app/workspace/automation/[wid]/crm/page";
import Emails from "../apps/web/app/workspace/automation/[wid]/emails/page";
import Reports from "../apps/web/app/workspace/automation/[wid]/reports/page";
import type { Features } from "../packages/contracts/features";
import { features } from "../packages/providers/features";
// What a real server offers has to open there, and its switches have to arrive.
const wid = "00000000-0000-4000-8000-000000000001";
const page = (
  show: (p: { params: Promise<{ wid: string }> }) => Promise<ReactElement>,
  id = wid,
) => show({ params: Promise.resolve({ wid: id }) });
const info = (list: Features) => ({
  minimum: { ios: "0", android: "0" },
  stores: { ios: null, android: null },
  scheme: "growthpilot",
  push: false,
  google: false,
  signUp: "open",
  features: list,
  links: { website: "", privacy: "", terms: "", support: "", status: "" },
});
const server = (env: Record<string, string>) => {
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("API_URL", "http://api:4000");
  vi.stubGlobal("fetch", async (url: string) => {
    expect(url).toBe("http://api:4000/v1/app");
    return Response.json(info(features({ APP_ENV: "production", ...env })));
  });
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("opens follow-ups, CRM and reports on a real server", async () => {
  server({ FOLLOWUP_LIVE: "true", CRM_LIVE: "true" });
  for (const show of [Crm, Emails, Reports])
    expect(isValidElement(await page(show))).toBe(true);
  await expect(page(Crm, "no-id")).rejects.toThrow("NEXT_HTTP_ERROR");
});
it("answers 404 for a part that is switched off", async () => {
  server({});
  expect(isValidElement(await page(Reports))).toBe(true);
  for (const show of [Crm, Emails])
    await expect(page(show)).rejects.toThrow("NEXT_HTTP_ERROR");
});
const compose = readFileSync("compose.production.yaml", "utf8");
const setup = readFileSync("infra/production/setup.sh", "utf8");
it("gives the website every setting that its texts read", () => {
  const web = /\n {2}web:\n([\s\S]*?)\n {2}api:\n/.exec(compose)![1]!;
  const source = readFileSync("apps/web/app/install.ts", "utf8");
  const read = [...source.matchAll(/\benv\.([A-Z_]+)/g)].map((m) => m[1]!);
  expect(read).toContain("CUSTOMER_MAIL_LIVE");
  for (const name of read) expect(web).toContain("      " + name + ": ${");
  // The sitemap and the picture of a shared link need the address of the server.
  for (const file of ["layout.tsx", "robots.ts", "sitemap.ts"])
    for (const [, name] of readFileSync(
      "apps/web/app/" + file,
      "utf8",
    ).matchAll(/process\.env\.([A-Z_]+)/g))
      expect(web, file).toContain("      " + name + ": ");
});
it("lists every switch of the server in a new settings file", () => {
  const switches = [...compose.matchAll(/\$\{([A-Z_]+_LIVE):-false\}/g)];
  expect(switches.length).toBeGreaterThan(10);
  for (const [, name] of switches)
    expect(setup).toMatch(new RegExp("^" + name + "=false$", "m"));
  for (const name of ["LIVE_PUBLISH_ENABLED", "OUTBOUND_CANARY"])
    expect(setup).toMatch(new RegExp("^" + name + "=", "m"));
});
