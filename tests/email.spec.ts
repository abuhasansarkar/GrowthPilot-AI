import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { email, headers, mail, origin, register } from "./helpers";
test("the website sends an email for a signed-in person and keeps strangers out", async ({
  page,
  request,
}) => {
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const address = email(),
    password = randomUUID(),
    message = {
      to: email(),
      subject: "Receipt " + randomUUID(),
      html: "<p>Thanks</p>",
      text: "Thanks. " + origin + "/workspace",
    };
  const send = (r: typeof request, data: object) =>
    r.post("/api/send-email", { data, headers });
  const stranger = await send(request, message);
  expect(stranger.status()).toBe(401);
  expect(await stranger.json()).toMatchObject({ code: "sign_in_required" });
  await register(page, address, password);
  const empty = await send(page.request, { to: message.to });
  expect(empty.status()).toBe(400);
  expect(await empty.json()).toMatchObject({ fields: ["subject", "text"] });
  const sent = await send(page.request, message);
  expect(sent.status()).toBe(200);
  expect(await sent.json()).toMatchObject({ status: "sent", live: false });
  expect(await mail(message.to, message.subject)).toBe(origin + "/workspace");
});
