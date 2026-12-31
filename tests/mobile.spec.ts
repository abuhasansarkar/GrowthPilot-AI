import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { mobileApi } from "../packages/mobile/client";
import { preset } from "../packages/contracts/journeys";
import { taskBoard } from "../packages/contracts/office";
import { ApiFailure } from "../packages/mobile/transport";
import { create, email, enroll, origin, patient, register } from "./helpers";
const scan = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
  ).toEqual([]);
// The client that the Expo app uses, against the running server.
test("a phone signs in with a code, works on tasks and is signed out from the website", async ({
  page,
}) => {
  test.setTimeout(120000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const address = email(),
    password = randomUUID();
  await register(page, address, password);
  const otp = await enroll(page, password);
  const wid = await create(page, "Mobile studio", "Aarhus");
  const kept = new Map<string, string>();
  let ended = 0;
  const api = mobileApi({
    origin,
    local: true,
    device: { name: "Test phone", platform: "android", version: "1.0.0" },
    signedOut: () => ended++,
    store: {
      getItemAsync: async (k) => kept.get(k) ?? null,
      setItemAsync: async (k, v) => void kept.set(k, v),
      deleteItemAsync: async (k) => void kept.delete(k),
    },
  });
  expect((await api.info()).scheme).toBe("growthpilot");
  await expect(api.workspaces()).rejects.toMatchObject({
    status: 401,
    code: "sign_in_required",
  });
  const step = await patient(
    () =>
      api.signIn(address, password).catch((e: ApiFailure) => {
        if (e.status !== 429) throw e;
        expect(e.code).toBe("rate_limited");
        return e;
      }),
    (r) => (r instanceof ApiFailure ? r.retryAfterSeconds : undefined),
  );
  if (step instanceof ApiFailure) throw step;
  const { challenge } = step;
  expect(challenge).toBeTruthy();
  await expect(api.home(wid)).rejects.toMatchObject({ status: 401 });
  expect((await api.verify(challenge!, await otp.totp())).user).toMatchObject({
    email: address,
    mfa: true,
  });
  expect((await api.session()).device?.name).toBe("Test phone");
  expect(await api.workspaces("Mobile")).toMatchObject([
    { id: wid, role: "owner" },
  ]);
  const path = ["v1", "workspaces", wid, "tasks"];
  const { me, today } = await api.client.json(path, taskBoard);
  expect((await api.brand(wid)).facts).toEqual([]);
  for (const segment of ["B2B", "B2C"] as const) {
    expect(await api.monthlySales(wid, today.slice(0, 7), segment)).toEqual({
      activity: false,
      customers: 0,
      refunds: 0,
      sales: 0,
    });
  }
  const workflow = randomUUID();
  const design = {
    ...preset("lead", me),
    branches: [{ atLeast: 10000, task: "Review the proposal" }],
  };
  expect(await api.previewWorkflow(wid, workflow, design)).toMatchObject({
    eligible: 0,
    rows: [],
  });
  expect((await api.workflows(wid)).flows).toEqual([]);
  expect(
    (
      await api.changeWorkflow(wid, {
        action: "save",
        design,
        id: workflow,
        revision: 0,
      })
    ).flows,
  ).toMatchObject([{ id: workflow, active: false, design }]);
  expect(await api.workflowTasks(wid)).toEqual([]);
  await expect(
    api.finishWorkflowTask(wid, randomUUID(), 1),
  ).rejects.toMatchObject({ status: 409 });

  const id = randomUUID();
  await api.client.json(path, taskBoard, {
    method: "POST",
    body: {
      id,
      action: "create",
      title: "Check results",
      due: today,
      note: "Private",
      assignee: me,
    },
  });
  expect(await api.home(wid)).toMatchObject({
    name: "Mobile studio",
    tasks: { today: 1, overdue: 0 },
    waiting: 0,
  });
  const first = await api.openTasks(wid, { limit: 1 });
  expect(first.items).toMatchObject([{ id, revision: 1 }]);
  expect(first.items[0]).not.toHaveProperty("note");
  const finish = { id, revision: 1, action: "finish" } as const;
  expect(await api.updateTask(wid, finish)).toMatchObject({ id, revision: 2 });
  await expect(api.updateTask(wid, finish)).rejects.toMatchObject({
    status: 409,
    code: "conflict",
  });
  expect((await api.openTasks(wid)).items).toEqual([]);
  expect(
    await api.updateTask(wid, { action: "reopen", id, revision: 2 }),
  ).toMatchObject({ id, revision: 3, done: null });
  expect((await api.approvals(wid)).items).toEqual([]);
  expect((await api.schedule(wid, today, today)).items).toEqual([]);
  expect((await api.notices(wid)).nextCursor).toBeNull();
  // The same person continues from the website, as somebody with Google does.
  let opened = "";
  const agreed = await api.signInWithBrowser(
    async (url) => {
      opened = url;
      await page.goto(url);
      await expect(page.getByText(address)).toBeVisible();
      await scan(page);
      const answer = page.waitForResponse("**/v1/sessions/handoff");
      await page
        .getByRole("button", { name: "Open the app", exact: true })
        .click();
      return { type: "success", url: (await (await answer).json()).url };
    },
    {
      random: () => randomUUID() + randomUUID(),
      sha256: async (text) =>
        createHash("sha256").update(text).digest("base64"),
    },
  );
  expect(opened).toMatch(/\/account\?app=[\w-]{43}$/);
  expect(agreed?.user).toMatchObject({ email: address, mfa: true });
  expect((await api.home(wid)).name).toBe("Mobile studio");
  await page.goto("/workspace/settings");
  await page
    .getByRole("button", { name: "Sign out Test phone", exact: true })
    .first()
    .click();
  await expect(page.getByText("Test phone is signed out.")).toBeVisible();
  await expect(api.home(wid)).rejects.toMatchObject({ status: 401 });
  expect(ended).toBe(1);
  expect(kept.size).toBe(0);
});
