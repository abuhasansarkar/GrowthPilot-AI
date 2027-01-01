import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { mobileApi } from "../packages/mobile/client";
import { tolerant } from "../packages/mobile/tolerant";
import { createTransport, newKey } from "../packages/mobile/transport";
const origin = "https://app.example.test";
const ok = z.object({ ok: z.boolean() });
const pause = async () => {};
type Sent = [url: string, init: RequestInit];
type Send = (...call: Sent) => Promise<Response>;
const header = (call: Sent, name: string) =>
  new Headers(call[1].headers).get(name);
const device = { name: "Phone", platform: "ios", version: "1.0.0" } as const;
function memory(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItemAsync: async (k: string) => kept.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => void kept.set(k, v),
    deleteItemAsync: async (k: string) => void kept.delete(k),
  };
}
const user = {
  id: "u",
  email: "demo@example.test",
  mfa: true,
  mfaReminder: false,
  google: false,
};
const later = new Date(Date.now() + 86400000).toISOString();
it("limits the destination and sends a token but never a cookie", async () => {
  for (const url of [
    "http://example.test",
    "http://localhost:3000",
    origin + "/path",
    origin + "?test",
    "https://a:b@example.test",
  ])
    expect(() => createTransport({ origin: url })).toThrow();
  expect(() =>
    createTransport({ origin: "http://10.0.2.2:3100", local: true }),
  ).not.toThrow();
  const send = vi.fn<Send>(async () => Response.json({ ok: true }));
  const client = createTransport({ origin, fetch: send, token: () => "abc" });
  for (const segment of ["..", "a/b", "\\outside", ""])
    await expect(client.json(["v1", segment], ok)).rejects.toThrow();
  await client.json(["v1", "workspaces"], ok, {
    query: { q: "a+b &c", limit: 1, cursor: undefined },
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    origin + "/v1/workspaces?q=a%2Bb%20%26c&limit=1",
    expect.objectContaining({
      credentials: "omit",
      redirect: "error",
      headers: { Authorization: "Bearer abc" },
    }),
  );
});
it("quotes the brand revision and skips automatic retries of stale facts", async () => {
  const wid = randomUUID(),
    fid = randomUUID();
  const send = vi.fn<Send>(async () =>
    Response.json(
      { code: "precondition_failed", retryable: false },
      { status: 412 },
    ),
  );
  const api = mobileApi({
    origin,
    device,
    store: memory(),
    fetch: send,
    pause,
  });
  await expect(
    api.reviseFact(wid, fid, 4, { action: "approve" }),
  ).rejects.toMatchObject({ status: 412 });
  expect(send).toHaveBeenCalledTimes(1);
  expect(header(send.mock.calls[0]!, "If-Match")).toBe('"4"');
});
it("asks whether the account may add a workspace", async () => {
  const answer = {
    next: "none",
    workspace: { id: randomUUID(), name: "Harbor Wash" },
    message: "The free trial covers one workspace.",
  };
  const send = vi.fn<Send>(async () => Response.json(answer));
  const api = mobileApi({
    origin,
    device,
    store: memory({ "growthpilot.session": "secret" }),
    fetch: send,
    pause,
  });
  expect(await api.allowance()).toEqual(answer);
  expect(send.mock.calls[0]![0]).toBe(origin + "/v1/account/allowance");
});
it("signs in through both steps and keeps the token out of the screens", async () => {
  const store = memory();
  const send = vi.fn(async (url: string, init: RequestInit) =>
    Response.json(
      url.endsWith("/verify")
        ? { token: "secret", challenge: null, expiresAt: later, user }
        : url.endsWith("/sessions") && init.method === "POST"
          ? { token: null, challenge: "step", expiresAt: later, user: null }
          : [],
    ),
  );
  const api = mobileApi({ origin, fetch: send, store, device, pause });
  expect(await api.signIn(user.email, "sample")).toEqual({
    challenge: "step",
    user: null,
  });
  expect(await api.signedIn()).toBe(false);
  expect(await api.verify("step", "123456")).toEqual({ challenge: null, user });
  expect(await api.signedIn()).toBe(true);
  expect([...store.kept.values()]).toEqual(["secret"]);
  await api.workspaces();
  const [first, second, third] = send.mock.calls as Sent[];
  expect(JSON.parse(first![1].body as string)).toMatchObject({ device });
  expect(header(first!, "authorization")).toBeNull();
  expect(header(second!, "idempotency-key")).toBeNull();
  expect(header(third!, "authorization")).toBe("Bearer secret");
});
it("forgets the token when the server refuses it, and on sign-out without a connection", async () => {
  const store = memory({ "growthpilot.session": "old" }),
    signedOut = vi.fn();
  const api = mobileApi({
    origin,
    store,
    device,
    signedOut,
    pause,
    fetch: async () =>
      Response.json({ code: "sign_in_required" }, { status: 401 }),
  });
  await expect(api.workspaces()).rejects.toMatchObject({
    status: 401,
    code: "sign_in_required",
  });
  expect(signedOut).toHaveBeenCalledTimes(1);
  expect(store.kept.size).toBe(0);
  const other = memory({ "growthpilot.session": "old" });
  const offline = mobileApi({
    origin,
    store: other,
    device,
    pause,
    fetch: async () => {
      throw Error("offline");
    },
  });
  await offline.signOut();
  expect(other.kept.size).toBe(0);
});
it("stops a retry when the person switched accounts and ignores a late 401 from the previous session", async () => {
  let token = "earlier";
  const send = vi.fn<Send>(async () => {
    throw Error("offline");
  });
  const signedOut = vi.fn();
  const client = createTransport({
    origin,
    fetch: send,
    token: () => token,
    signedOut,
    pause: async () => {
      token = "later";
    },
  });
  await expect(
    client.json(["v1", "workspaces"], ok, { method: "POST", body: {} }),
  ).rejects.toMatchObject({ kind: "cancelled" });
  expect(send).toHaveBeenCalledTimes(1);
  send.mockImplementation(async () => {
    token = "newest";
    return Response.json({}, { status: 401 });
  });
  await expect(client.json(["v1", "workspaces"], ok)).rejects.toMatchObject({
    status: 401,
  });
  expect(signedOut).not.toHaveBeenCalled();
});
it("never auto-repeats a sign-in through the generic client", async () => {
  const send = vi.fn<Send>(async () => {
    throw Error("offline");
  });
  const client = createTransport({ origin, fetch: send, pause });
  await expect(
    client.json(["v1", "sessions"], ok, { method: "POST", body: {} }),
  ).rejects.toMatchObject({ kind: "network" });
  expect(send).toHaveBeenCalledTimes(1);
  for (const retries of [-1, NaN, Infinity, 0.5])
    expect(() => createTransport({ origin, retries })).toThrow();
});
it("repeats a lost write with the same key and stops after the last try", async () => {
  let tries = 0;
  const replies = [
    async () => {
      throw Error("connection lost");
    },
    async () =>
      Response.json(
        { code: "in_progress", retryable: true, message: "Still running" },
        { status: 409 },
      ),
    async () => Response.json({ ok: true }),
  ];
  const send = vi.fn<Send>(async () => replies[tries++]!());
  const waits: number[] = [];
  const client = createTransport({
    origin,
    fetch: send,
    pause: async (ms) => void waits.push(ms),
  });
  await client.json(["v1", "tasks"], ok, { method: "POST", body: { a: 1 } });
  const keys = send.mock.calls.map((c) => header(c as Sent, "idempotency-key"));
  expect(new Set(keys).size).toBe(1);
  expect(keys[0]).toMatch(/^[\w-]{16,100}$/);
  expect(waits).toEqual([500, 1000]);
  const down = vi.fn(async () =>
    Response.json({ retryable: true }, { status: 503 }),
  );
  const broken = createTransport({ origin, fetch: down, pause });
  await expect(broken.json(["v1", "tasks"], ok)).rejects.toMatchObject({
    status: 503,
  });
  expect(down).toHaveBeenCalledTimes(3);
  down.mockClear();
  await expect(
    broken.json(["v1", "sessions"], ok, { method: "POST", once: true }),
  ).rejects.toMatchObject({ status: 503 });
  expect(down).toHaveBeenCalledTimes(1);
  const made = Array.from({ length: 500 }, newKey);
  expect(new Set(made).size).toBe(500);
  expect(made.every((k) => /^[\w-]{16,100}$/.test(k))).toBe(true);
});
it("keeps rate limits and stale writes actionable without retrying", async () => {
  for (const status of [401, 403, 409, 429, 500]) {
    const send = vi.fn(async () =>
      Response.json(
        {
          message: "Text for the person",
          trace: "reference",
          code: "conflict",
          retryable: status === 429,
          fields: ["name"],
        },
        { status, headers: { "Retry-After": "60" } },
      ),
    );
    await expect(
      createTransport({ origin, fetch: send, pause }).json(
        ["v1", "tasks"],
        ok,
        { method: "POST", body: {} },
      ),
    ).rejects.toMatchObject({
      kind: "http",
      status,
      message: "Request failed (" + status + ")",
      reason: "Text for the person",
      code: "conflict",
      fields: ["name"],
      retryAfterSeconds: 60,
      trace: "reference",
    });
    expect(send).toHaveBeenCalledTimes(1);
  }
});
it("distinguishes offline, cancelled, timeout and malformed responses", async () => {
  const cancelled = new AbortController();
  cancelled.abort();
  const send = vi.fn(async () => {
    throw Error("offline");
  });
  const client = createTransport({ origin, fetch: send, pause });
  await expect(
    client.json(["v1"], ok, { signal: cancelled.signal }),
  ).rejects.toMatchObject({ kind: "cancelled" });
  expect(send).not.toHaveBeenCalled();
  await expect(client.json(["v1"], ok)).rejects.toMatchObject({
    kind: "network",
    retryable: true,
  });
  const slow = createTransport({
    origin,
    timeoutMs: 10,
    pause,
    fetch: async (_, init) =>
      new Promise((_, reject) =>
        init.signal?.addEventListener("abort", () => reject(Error())),
      ),
  });
  await expect(slow.json(["v1"], ok)).rejects.toMatchObject({
    kind: "timeout",
  });
  const malformed = createTransport({
    origin,
    fetch: async () => Response.json({}),
  });
  await expect(malformed.json(["v1"], ok)).rejects.toMatchObject({
    kind: "invalid-response",
  });
  await expect(malformed.download(["v1"], "image/png")).rejects.toMatchObject({
    kind: "invalid-response",
  });
});
it("leaves multipart boundaries to fetch and reads binary data separately", async () => {
  const form = new FormData();
  form.append("rights", "true");
  const send = vi.fn<Send>(async () => Response.json({ ok: true }));
  const client = createTransport({ origin, fetch: send });
  await client.json(["v1", "assets"], ok, { method: "POST", form });
  expect(send.mock.calls[0]![1].body).toBe(form);
  expect(header(send.mock.calls[0]!, "content-type")).toBeNull();
  const image = createTransport({
    origin,
    fetch: async () =>
      new Response(new Uint8Array([1, 2]), {
        headers: { "Content-Type": "image/png" },
      }),
  });
  expect(
    new Uint8Array(await image.download(["v1", "image"], "image/png")),
  ).toEqual(new Uint8Array([1, 2]));
});
it("accepts what a newer server adds, but not what is missing", () => {
  const old = z.strictObject({
    state: z.enum(["open", "done"]),
    rows: z.array(
      z.strictObject({ id: z.string(), at: z.string().nullable() }),
    ),
  });
  const read = tolerant(old);
  expect(
    read.parse({
      state: "archived",
      added: 1,
      rows: [{ id: "1", at: null, color: "red" }],
    }),
  ).toEqual({ state: "archived", rows: [{ id: "1", at: null }] });
  expect(read.safeParse({ state: "open", rows: [{ at: null }] }).success).toBe(
    false,
  );
  expect(old.safeParse({ state: "archived", rows: [] }).success).toBe(false);
});
it("returns from the provider only with a ticket for this app", async () => {
  const ticket = "a".repeat(64),
    wid = randomUUID();
  const send = vi.fn<Send>(async (url) =>
    Response.json(
      url.endsWith("/start")
        ? { url: "https://provider.test/login" }
        : { workspace: wid, channel: "Threads", notice: "" },
    ),
  );
  const api = mobileApi({
    origin,
    fetch: send,
    store: memory(),
    device,
    pause,
  });
  const path: ["channels", string, string] = ["channels", wid, "threads"];
  const browser = vi.fn<
    (url: string, back: string) => Promise<{ type: string; url: string }>
  >(async () => ({
    type: "success",
    url: "growthpilot://connect?ticket=" + ticket,
  }));
  expect(await api.connect(path, browser)).toMatchObject({
    channel: "Threads",
    notice: "",
  });
  expect(browser).toHaveBeenCalledWith(
    "https://provider.test/login",
    "growthpilot://connect",
  );
  expect(JSON.parse(send.mock.calls[1]![1].body as string)).toEqual({ ticket });
  expect(await api.connect(path, async () => ({ type: "cancel" }))).toBeNull();
  expect(
    await api.connect(path, async () => ({
      type: "success",
      url: "growthpilot://connect?ticket=short",
    })),
  ).toBeNull();
});
it("loads nothing that exists only on a server", () => {
  const seen = new Set<string>(),
    outside = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    expect(code, file).not.toMatch(/process\.env|\bBuffer\b/);
    // Types are gone before the code reaches a phone.
    for (const [, type, from] of code.matchAll(
      /^(?:import|export)\s+(type\s)?[^;]*?from "([^"]+)";/gm,
    )) {
      if (type) continue;
      if (from!.startsWith(".")) visit(resolve(dirname(file), from + ".ts"));
      else outside.add(from!);
    }
  };
  visit(resolve("packages/mobile/client.ts"));
  expect(seen.size).toBeGreaterThan(5);
  expect([...outside]).toEqual(["zod"]);
});
