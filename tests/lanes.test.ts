import { type ArgumentsHost } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { Errors } from "../apps/api/errors";
import { inLanes } from "../apps/worker/lanes";
import { alerts, news } from "../packages/providers/release";
afterEach(() => {
  vi.restoreAllMocks();
});
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
it("a slow business does not hold up the others, and keeps its own order", async () => {
  const log: string[] = [];
  const task = (workspace: string, id: string, ms = 0) => ({
    workspace,
    id,
    ms,
    kind: "crm" as const,
  });
  await inLanes(
    [
      task("slow", "a", 60),
      task("slow", "b"),
      task("one", "c"),
      task("two", "d"),
    ],
    async (t) => {
      await rest(t.ms);
      log.push(t.id);
    },
  );
  expect(log.slice(0, 2).sort()).toEqual(["c", "d"]);
  expect(log.slice(2)).toEqual(["a", "b"]);
});
it("runs at most four businesses at once and customer emails one by one", async () => {
  const busy = { now: 0, most: 0 },
    mail = { now: 0, most: 0 };
  const count = async (c: typeof busy) => {
    c.most = Math.max(c.most, ++c.now);
    await rest(5);
    c.now--;
  };
  const tasks = Array.from({ length: 12 }, (_, i) => ({
    workspace: "w" + i,
    kind: i % 2 ? ("news" as const) : ("notify" as const),
  }));
  await inLanes(tasks, (t) =>
    Promise.all([count(busy), ...(t.kind === "news" ? [count(mail)] : [])]),
  );
  expect(busy.most).toBe(4);
  expect(mail.most).toBe(1);
});
it("warns before the disk is full and when automatic work stands still", () => {
  expect(alerts(0, 0, 0, 0, 0, 900, 0.15)).toEqual([]);
  expect(alerts(0, 0, 0, 0, 0, 901, 0.14)).toEqual(["tasks_late", "disk_low"]);
  const text = news(new Map(), ["tasks_late", "disk_low"], 0)?.text;
  expect(text).toContain("15 minutes late");
  expect(text).toContain("disk is free");
});
it("says that it is busy instead of failing when every connection is taken", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const answer = (method: string, error: object) => {
    const res = {
      headersSent: false,
      head: {} as Record<string, string>,
      code: 0,
      body: {} as Record<string, unknown>,
      setHeader: (name: string, value: string) => void (res.head[name] = value),
      hasHeader: () => false,
      status: (code: number) => ((res.code = code), res),
      json: (body: Record<string, unknown>) => void (res.body = body),
    };
    const http = { getRequest: () => ({ method }), getResponse: () => res };
    new Errors().catch(error, {
      switchToHttp: () => http,
    } as unknown as ArgumentsHost);
    return res;
  };
  const full = {
    code: "P2028",
    message:
      "Transaction API error: Unable to start a transaction in the given time.",
  };
  const page = answer("GET", full);
  expect(page).toMatchObject({
    code: 503,
    head: { "Retry-After": "5" },
    body: { code: "unavailable", retryable: true },
  });
  // A change can have several steps, so a program must not repeat it blindly.
  expect(answer("POST", { code: "P2024", message: "" })).toMatchObject({
    code: 503,
    body: { retryable: false },
  });
  // A transaction that ran too long is still a fault of ours.
  expect(
    answer("GET", { code: "P2028", message: "Transaction already closed" })
      .code,
  ).toBe(500);
  expect(log).toHaveBeenCalledTimes(3);
});
