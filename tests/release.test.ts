import { it, expect, vi, afterEach } from "vitest";
import { alerts, budgetAlert, frozen } from "../packages/providers/release";
afterEach(() => {
  vi.unstubAllEnvs();
});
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
