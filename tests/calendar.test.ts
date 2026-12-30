import { it, expect } from "vitest";
import {
  backoff,
  command,
  instants,
  nextSlot,
  resolve,
} from "../packages/contracts/calendar";
import { classifyFailure } from "../apps/worker/delivery";
import { FacebookError } from "../packages/providers/facebook";
import { WpError } from "../packages/providers/wordpress";
const iso = (ms: number) => new Date(ms).toISOString();
it("converts local time to UTC on both sides of a clock change", () => {
  const zone = "America/New_York";
  expect(iso(resolve("2030-01-08T10:00", zone))).toBe(
    "2030-01-08T15:00:00.000Z",
  );
  expect(iso(resolve("2030-07-09T10:00", zone))).toBe(
    "2030-07-09T14:00:00.000Z",
  );
  expect(iso(resolve("2030-01-08T10:00", "Asia/Dhaka"))).toBe(
    "2030-01-08T04:00:00.000Z",
  );
});
it("rejects a skipped hour and asks about a repeated one", () => {
  const zone = "America/New_York";
  expect(instants("2030-03-10T02:30", zone)).toEqual([]);
  expect(() => resolve("2030-03-10T02:30", zone)).toThrow(/does not exist/);
  expect(() => resolve("2030-11-03T01:30", zone)).toThrow(/twice/);
  expect(iso(resolve("2030-11-03T01:30", zone, "earlier"))).toBe(
    "2030-11-03T05:30:00.000Z",
  );
  expect(iso(resolve("2030-11-03T01:30", zone, "later"))).toBe(
    "2030-11-03T06:30:00.000Z",
  );
  expect(instants("2030-03-31T01:30", "Europe/London")).toEqual([]);
  expect(instants("2030-10-27T01:30", "Europe/London")).toHaveLength(2);
});
it("suggests the next free Tuesday or Thursday", () => {
  const now = Date.parse("2030-01-07T12:00:00Z");
  expect(nextSlot([], "10:00", "UTC", now)).toBe("2030-01-08T10:00");
  expect(nextSlot(["2030-01-08T09:00"], "10:00", "UTC", now)).toBe(
    "2030-01-10T10:00",
  );
  // A campaign with its own posting days keeps them.
  expect(nextSlot([], "10:00", "UTC", now, [1, 5])).toBe("2030-01-11T10:00");
});
it("backs off with jitter and respects Retry-After", () => {
  expect(backoff(1, 0, 0)).toBe(15);
  expect(backoff(1, 0, 1)).toBe(30);
  expect(backoff(4, 0, 1)).toBe(240);
  expect(backoff(1, 900, 1)).toBe(900);
});
it("retries only failures that happened before acceptance", () => {
  const of = (e: unknown) => classifyFailure(e).status;
  expect(of(new FacebookError("Rate limited", true))).toBe("retry");
  expect(of(new FacebookError("Expired or revoked token (Meta 190)"))).toBe(
    "blocked",
  );
  expect(of(new FacebookError("Denied scope (Meta 200)"))).toBe("blocked");
  expect(of(new FacebookError("Rejected image"))).toBe("failed");
  expect(of(new FacebookError("Unknown outcome (HTTP 500)"))).toBe("uncertain");
  expect(of(new Error("timeout"))).toBe("uncertain");
  expect(of(new WpError("conflict", "Changed"))).toBe("blocked");
});
it("rejects invalid dates, empty batches and unknown fields", () => {
  const items = [{ id: crypto.randomUUID(), revision: 1 }];
  const ok = (v: unknown) => command.safeParse(v).success;
  expect(ok({ action: "move", items, local: "2030-01-08T10:00" })).toBe(true);
  expect(ok({ action: "move", items, local: "2030-02-30T10:00" })).toBe(false);
  expect(ok({ action: "cancel", items: [] })).toBe(false);
  expect(ok({ action: "pause", workspace: "x" })).toBe(false);
});
