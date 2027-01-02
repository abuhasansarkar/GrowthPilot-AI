import { EventEmitter } from "node:events";
import type { RequestOptions } from "node:https";
import { beforeEach, expect, it, vi } from "vitest";
// Records the connection that would be opened. Nothing is sent.
const wire = vi.hoisted(() => ({
  calls: [] as { options: RequestOptions; body: string }[],
  status: 204 as number | "broken",
}));
vi.mock("node:https", async (load) => ({
  ...(await load<object>()),
  request: (options: RequestOptions, answer: (res: unknown) => void) => {
    const req = new EventEmitter() as EventEmitter & {
      end: (body: string) => void;
    };
    req.end = (body) => {
      wire.calls.push({ options, body });
      queueMicrotask(() =>
        wire.status === "broken"
          ? req.emit("error", Error("reset"))
          : answer({ statusCode: wire.status, destroy: () => undefined }),
      );
    };
    return req;
  },
}));
import { deliver } from "../packages/providers/crm";
import { postPublic } from "../packages/providers/webhook";
const url = "https://hooks.crm-fixture.com/in/abc",
  found = async () => ["93.184.216.34"];
beforeEach(() => {
  wire.calls.length = 0;
  wire.status = 204;
});
it("connects to the checked address and keeps the name for the certificate", async () => {
  const lookup = vi.fn(found);
  expect(await postPublic(url, { "x-test": "1" }, "é", lookup)).toBe(204);
  // One lookup only. A second answer could point somewhere else.
  expect(lookup).toHaveBeenCalledExactlyOnceWith("hooks.crm-fixture.com");
  expect(wire.calls).toEqual([
    {
      body: "é",
      options: expect.objectContaining({
        hostname: "93.184.216.34",
        servername: "hooks.crm-fixture.com",
        path: "/in/abc",
        port: 443,
        method: "POST",
        agent: false,
        headers: expect.objectContaining({
          "x-test": "1",
          Host: "hooks.crm-fixture.com",
          "Content-Length": 2,
        }),
      }),
    },
  ]);
});
it("never opens a connection into a private network", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.5",
    "172.17.0.2",
    "192.168.1.1",
    "169.254.169.254",
    "168.63.129.16",
    "100.64.0.1",
    "0.0.0.0",
  ])
    await expect(
      postPublic(url, {}, "", async () => ["93.184.216.34", address]),
    ).rejects.toThrow(/blocked/);
  for (const bad of [
    "http://hooks.crm-fixture.com/",
    "https://127.0.0.1/",
    "https://redis/",
    "https://hooks.crm-fixture.com:6379/",
    "https://hooks.crm-fixture.com/?next=1",
  ])
    await expect(postPublic(bad, {}, "", found)).rejects.toThrow();
  await expect(postPublic(url, {}, "", async () => [])).rejects.toThrow();
  expect(wire.calls).toHaveLength(0);
});
it("gives up on a name that never answers", async () => {
  await expect(
    postPublic(url, {}, "", () => new Promise(() => undefined), 20),
  ).rejects.toThrow(/DNS/);
});
it("repeats an update only when the receiver may accept it later", async () => {
  const event = {
    schema: 1 as const,
    workspace: crypto.randomUUID(),
    eventId: crypto.randomUUID(),
    type: "test" as const,
    occurredAt: new Date().toISOString(),
    version: 1,
  };
  const to = { url, key: "k".repeat(64), name: "CRM", id: "x", live: true };
  const local = vi.fn<typeof fetch>();
  const send = () =>
    deliver(event, to, local, (target, headers, body) =>
      postPublic(target, headers, body, found),
    );
  for (const [status, result] of [
    [200, "accepted"],
    [204, "accepted"],
    [301, "rejected"],
    [401, "rejected"],
    [410, "rejected"],
    [408, "temporary"],
    [429, "temporary"],
    [503, "temporary"],
    ["broken", "temporary"],
  ] as const) {
    wire.status = status;
    expect(await send()).toBe(result);
  }
  // A customer's address never goes through the open local way.
  expect(local).not.toHaveBeenCalled();
  const ids = wire.calls.map(
    (c) => (c.options.headers as Record<string, string>)["idempotency-key"],
  );
  expect(new Set(ids)).toEqual(new Set([event.eventId]));
});
