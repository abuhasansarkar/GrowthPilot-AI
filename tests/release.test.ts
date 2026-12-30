import { it, expect, vi, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  alerts,
  budgetAlert,
  frozen,
  notifyChanges,
} from "../packages/providers/release";
afterEach(() => {
  vi.unstubAllEnvs();
});
it("refuses to start a second copy on a used port", async () => {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const cwd = mkdtempSync(join(tmpdir(), "growthpilot-"));
  writeFileSync(join(cwd, ".env"), "");
  const url = "http://127.0.0.1:" + port;
  let output = "";
  try {
    execFileSync(process.execPath, [resolve("infra/start.mjs"), "--preview"], {
      cwd,
      env: { ...process.env, APP_URL: url, API_URL: url },
      stdio: "pipe",
      timeout: 20000,
    });
  } catch (e) {
    output = String((e as { stderr: Buffer }).stderr);
  } finally {
    server.close();
    rmSync(cwd, { recursive: true, force: true });
  }
  expect(output).toContain("Port " + port + " is in use");
}, 30000);
it("enforces global pause even for canary", () => {
  vi.stubEnv("OUTBOUND_CANARY", "one");
  vi.stubEnv("OUTBOUND_PAUSED", "true");
  expect(frozen("one")).toBe(true);
});
it("alerts only beyond operational thresholds", () => {
  expect(alerts(100, 2, 4, 120, 0)).toEqual([]);
  expect(alerts(100, 3, 5, 121, 1)).toEqual([
    "high_5xx",
    "auth_failures",
    "queue_lag",
    "uncertain_delivery",
  ]);
});
it("warns at four of five daily model calls and stops at cap", () => {
  expect([3, 4, 5, 6].map((n) => budgetAlert(n, 5))).toEqual([
    "normal",
    "warning",
    "stop",
    "stop",
  ]);
});

it("retries failed alerts and recoveries without repeating a successful delivery", async () => {
  const seen = new Map<string, number>();
  const refuse = async () => {
    throw Error("offline");
  };
  const ok = vi.fn(async () => {});
  await expect(
    notifyChanges(seen, ["database_down"], 0, refuse),
  ).rejects.toThrow();
  expect(seen.size).toBe(0);
  await notifyChanges(seen, ["database_down"], 1000, ok);
  await notifyChanges(seen, ["database_down"], 2000, ok);
  expect(ok).toHaveBeenCalledTimes(1);
  await expect(notifyChanges(seen, [], 3000, refuse)).rejects.toThrow();
  expect(seen.size).toBe(1);
  await notifyChanges(seen, [], 4000, ok);
  expect(ok).toHaveBeenCalledTimes(2);
  expect(seen.size).toBe(0);
});
