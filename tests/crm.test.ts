import { createServer } from "node:http";
import { priorWeek } from "../packages/db/reports";
import { reportPlan } from "../packages/contracts/reports";
import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { authentic, sign, target, deliver } from "../packages/providers/crm";
import { envelope, crmCommand } from "../packages/contracts/crm";
const workspace = randomUUID(),
  secret = randomUUID(),
  env = {
    APP_ENV: "local",
    DEMO_ENABLED: "true",
    API_URL: "http://127.0.0.1:4106",
  };
const event = {
  schema: 1 as const,
  workspace,
  eventId: randomUUID(),
  type: "test" as const,
  occurredAt: new Date().toISOString(),
  version: 1,
};
it("limits CRM destinations to a server-configured local workspace", () => {
  expect(target(workspace, secret, env).url).toBe(
    env.API_URL + "/v1/crm-receiver",
  );
  const custom = {
    ...env,
    CRM_LOCAL_WORKSPACE: workspace,
    CRM_LOCAL_URL: "http://127.0.0.1:5509/gp",
    CRM_LOCAL_SIGNING_KEY: randomUUID(),
  };
  const https = { ...custom, CRM_LOCAL_URL: "https://crm.example.test/hook" };
  expect(() => target(workspace, secret, https)).toThrow();
  expect(
    target(workspace, secret, { ...https, CRM_TEST_SEND: "true" }).url,
  ).toBe(https.CRM_LOCAL_URL);
  expect(() =>
    target(workspace, secret, { ...custom, CRM_TEST_SEND: "true" }),
  ).toThrow();
  expect(target(workspace, secret, custom).url).toBe(custom.CRM_LOCAL_URL);
  expect(target(randomUUID(), secret, custom).url).toBe(
    env.API_URL + "/v1/crm-receiver",
  );
  for (const changes of [
    { APP_ENV: "production" },
    { DEMO_ENABLED: "false" },
    { LIVE_PUBLISH_ENABLED: "true" },
    { CRM_LOCAL_URL: "http://example.org:5509/" },
    { CRM_LOCAL_URL: "http://user@127.0.0.1:5509/" },
    { CRM_LOCAL_SIGNING_KEY: "" },
  ])
    expect(() =>
      target(workspace, secret, { ...custom, ...changes }),
    ).toThrow();
  expect(
    crmCommand.safeParse({
      action: "test",
      revision: 1,
      url: "http://elsewhere.test",
    }).success,
  ).toBe(false);
});
it("withdrawals cannot include an address and test events contain no contact", () => {
  const withdraw = {
    ...event,
    type: "contact.withdraw",
    contactId: randomUUID(),
  };
  expect(envelope.parse(withdraw)).toEqual(withdraw);
  for (const body of [event, withdraw])
    expect(
      envelope.safeParse({ ...body, email: "test@example.test" }).success,
    ).toBe(false);
});
it("verifies original bytes, workspace key and freshness", () => {
  const body = Buffer.from("example"),
    at = "1800000000",
    now = Number(at) * 1000,
    sig = sign(body, at, secret);
  expect(authentic(body, at, sig, secret, now)).toBe(true);
  expect(authentic(Buffer.from("changed"), at, sig, secret, now)).toBe(false);
  expect(authentic(body, at, sig, randomUUID(), now)).toBe(false);
  expect(authentic(body, at, sig, secret, now + 300001)).toBe(false);
});
it("signs each delivery, rejects redirects and retries only transient errors", async () => {
  for (const status of [202, 302, 401, 408, 429, 500]) {
    let captured: RequestInit | undefined;
    const result = await deliver(
      event,
      target(workspace, secret, env),
      async (_, init) => {
        captured = init;
        return new Response(null, { status });
      },
    );
    expect(captured?.redirect).toBe("manual");
    const h = new Headers(captured?.headers);
    expect(h.get("idempotency-key")).toBe(event.eventId);
    expect(
      authentic(
        Buffer.from(String(captured?.body)),
        h.get("x-gp-time")!,
        h.get("x-gp-signature")!,
        secret,
      ),
    ).toBe(true);
    expect(result).toBe(
      status === 202
        ? "accepted"
        : [302, 401].includes(status)
          ? "rejected"
          : "temporary",
    );
  }
});

it("respects daylight changes and rejects invalid report schedules", () => {
  const end = new Date("2026-03-30T08:00:00Z");
  expect(priorWeek(end, "Europe/London").toISOString()).toBe(
    "2026-03-23T09:00:00.000Z",
  );
  const settings = { revision: 0, active: true, weekday: 1, clock: "09:00" };
  expect(reportPlan.parse(settings)).toEqual(settings);
  for (const extra of [
    { clock: "24:00" },
    { weekday: 7 },
    { recipient: "me@example.test" },
  ])
    expect(reportPlan.safeParse({ ...settings, ...extra }).success).toBe(false);
});

it("delivers to a separate loopback CRM with its own key and a stable idempotency key", async () => {
  const key = randomUUID();
  const received: {
    url: string | undefined;
    id: string | undefined;
    valid: boolean;
    data: string;
  }[] = [];
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (chunk: Buffer) => parts.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(parts);
      received.push({
        url: req.url,
        id: req.headers["idempotency-key"] as string,
        valid: authentic(
          body,
          String(req.headers["x-gp-time"]),
          String(req.headers["x-gp-signature"]),
          key,
        ),
        data: body.toString(),
      });
      res.writeHead(received.length === 1 ? 503 : 204);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing local receiver");
    const endpoint = target(workspace, secret, {
      ...env,
      CRM_LOCAL_WORKSPACE: workspace,
      CRM_LOCAL_URL: "http://127.0.0.1:" + address.port + "/incoming",
      CRM_LOCAL_SIGNING_KEY: key,
    });
    const contact = {
      ...event,
      contactId: randomUUID(),
      email: "lead@example.test",
      stage: "new" as const,
      type: "contact.upsert" as const,
    };
    expect(await deliver(contact, endpoint)).toBe("temporary");
    expect(await deliver(contact, endpoint)).toBe("accepted");
    const expected = {
      url: "/incoming",
      id: event.eventId,
      valid: true,
      data: JSON.stringify(contact),
    };
    expect(received).toEqual([expected, expected]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
