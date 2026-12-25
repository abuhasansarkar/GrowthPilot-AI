import { expect, it } from "vitest";
import {
  at,
  automation,
  defaults,
  emailAt,
  inside,
  nextWeekly,
  preferences,
} from "../packages/contracts/agency";
const ms = (iso: string) => Date.parse(iso);
const iso = (value: number | null) =>
  value === null ? null : new Date(value).toISOString();
it("handles quiet hours that cross midnight", () => {
  expect(inside("23:30", "21:00", "07:00")).toBe(true);
  expect(inside("06:59", "21:00", "07:00")).toBe(true);
  expect(inside("07:00", "21:00", "07:00")).toBe(false);
  expect(inside("12:00", "09:00", "17:00")).toBe(true);
  expect(inside("12:00", "09:00", "09:00")).toBe(false);
});
it("sends a digest after the oldest notice and instant mail outside quiet hours", () => {
  const daily = defaults("America/New_York");
  const instant = { ...daily, mode: "instant" as const };
  // 14:00 UTC is 09:00 in winter.
  expect(
    iso(emailAt(daily, ms("2030-01-08T13:00Z"), ms("2030-01-08T13:00Z"))),
  ).toBe("2030-01-08T14:00:00.000Z");
  expect(
    iso(emailAt(daily, ms("2030-01-08T15:00Z"), ms("2030-01-08T15:00Z"))),
  ).toBe("2030-01-09T14:00:00.000Z");
  const noon = ms("2030-01-08T17:00Z");
  expect(emailAt(instant, noon, noon)).toBe(noon);
  // 22:00 local waits for 07:00 local.
  expect(iso(emailAt(instant, noon, ms("2030-01-09T03:00Z")))).toBe(
    "2030-01-09T12:00:00.000Z",
  );
  expect(emailAt({ ...daily, mode: "off" }, noon, noon)).toBeNull();
  expect(preferences.safeParse({ ...daily, digest: "23:00" }).success).toBe(
    false,
  );
});
it("keeps the weekly local time across clock changes", () => {
  const zone = "America/New_York";
  const first = nextWeekly(0, "09:00", zone, ms("2030-03-02T00:00Z"));
  expect(iso(first)).toBe("2030-03-03T14:00:00.000Z");
  expect(iso(nextWeekly(0, "09:00", zone, first))).toBe(
    "2030-03-10T13:00:00.000Z",
  );
  // 02:30 does not exist on 10 March, so the next valid hour is used.
  expect(iso(at("2030-03-10", "02:30", zone))).toBe("2030-03-10T07:30:00.000Z");
});
it("rejects unbounded rules and batches", () => {
  const id = "00000000-0000-4000-8000-000000000000";
  const rule = {
    action: "rule",
    campaign: id,
    reviewer: id,
    weekday: 1,
    time: "09:00",
    cap: 8,
  };
  expect(automation.safeParse(rule).success).toBe(true);
  expect(automation.safeParse({ ...rule, cap: 0 }).success).toBe(false);
  expect(automation.safeParse({ ...rule, approve: true }).success).toBe(false);
  expect(
    automation.safeParse({ action: "batch", name: "A", items: [] }).success,
  ).toBe(false);
});
