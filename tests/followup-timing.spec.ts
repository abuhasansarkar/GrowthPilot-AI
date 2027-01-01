import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  register,
  button,
  email,
  create,
  headers,
  mail,
  origin,
  inbox,
} from "./helpers";
import type { FlowView } from "../packages/contracts/followups";

test("Mailpit delivers both approved steps once a minute apart and retains the enrollment version", async ({
  page: p,
}) => {
  test.setTimeout(135000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const wid = await create(p, "Sequence timing", "London");
  const root = "/v1/workspaces/" + wid,
    path = root + "/followups";
  const recipient = email(),
    tag = randomUUID().slice(0, 7);
  const steps = [
    { subject: "First " + tag, body: "Your request reached us.", minutes: 0 },
    { subject: "Second " + tag, body: "Your original follow-up.", minutes: 1 },
  ];
  const save = async (revision: number, second: string) => {
    const response = await p.request.post(path, {
      headers,
      data: {
        action: "save",
        active: true,
        revision,
        steps: [steps[0], { ...steps[1], subject: second }],
      },
    });
    expect(response.ok()).toBeTruthy();
  };
  const contact = async () =>
    ((await (await p.request.get(path)).json()) as FlowView).contacts[0]!;
  const messages = async () => {
    // Other tests may fill the same inbox, so only this person is searched.
    const data = (await (
      await fetch(
        inbox + "search?query=" + encodeURIComponent("to:" + recipient),
      )
    ).json()) as {
      messages: {
        Subject: string;
        To: { Address: string }[];
        Created: string;
      }[];
    };
    return data.messages
      .filter((m) => m.To[0]?.Address === recipient && m.Subject.includes(tag))
      .sort((a, b) => Date.parse(a.Created) - Date.parse(b.Created));
  };
  await save(0, steps[1]!.subject);
  const lead = await p.request.post(root + "/insights/demo", {
    headers,
    data: {
      event: {
        type: "form_success",
        id: randomUUID(),
        at: new Date().toISOString(),
        consent: false,
      },
      signup: { optIn: true, email: recipient },
    },
  });
  expect((await lead.json()).enrollment).toBe("pending");
  await p.goto(await mail(recipient, "Confirm quote emails"));
  await button(p, "Confirm email").click();
  await expect
    .poll(async () => (await contact()).sent, { timeout: 15000 })
    .toBe(1);
  const first = await contact();
  expect(first.status).toBe("queued");
  expect(first.version).toBe(1);
  expect((await messages()).map((m) => m.Subject)).toEqual([steps[0]!.subject]);
  await save(1, "Replacement " + tag);
  await expect
    .poll(async () => (await contact()).status, {
      timeout: 85000,
      intervals: [1000, 3000, 5000],
    })
    .toBe("complete");
  const row = await contact();
  expect(row.sent).toBe(2);
  expect(row.version).toBe(1);
  const received = await messages();
  expect(received.map((m) => m.Subject)).toEqual(steps.map((s) => s.subject));
  expect(Date.parse(received[1]!.Created)).toBeGreaterThanOrEqual(
    Date.parse(first.due),
  );
  const elapsed = Number(
    (Date.parse(received[1]!.Created) - Date.parse(received[0]!.Created)) /
      1000,
  );
  console.log("Mailpit interval (seconds)", elapsed);
  expect(elapsed).toBeGreaterThanOrEqual(60);
});
