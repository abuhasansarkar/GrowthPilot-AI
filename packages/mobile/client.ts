import { z } from "zod";
import {
  assignedTasks,
  command as workflowCommand,
  journeyPreview,
  journeyBoard,
  type Design,
} from "../contracts/journeys";
import { monthly } from "../contracts/sales";
import { editFact } from "../contracts/hub";
import { brand, revised } from "../contracts/publishing-responses";
import * as app from "../contracts/app";
import { changed } from "../contracts/automation-responses";
import { taskPage, taskReceipt, taskStatus } from "../contracts/office";
import { decision } from "../contracts/review";
import {
  allowance,
  done,
  notices,
  workspaceList,
} from "../contracts/responses";
import { createTransport, type Config } from "./transport";
// The part of expo-secure-store that this client uses.
export type SecureStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};
type Setup = Omit<Config, "token" | "signedOut"> & {
  store: SecureStore;
  device: z.infer<typeof app.device>;
  // Show the sign-in screen again.
  signedOut?: () => void;
};
type Page = { limit?: number; cursor?: string };
type Browser = (
  url: string,
  back: string,
) => Promise<{ type: string; url?: string }>;
const place = "growthpilot.session";
export function mobileApi({ store, device, signedOut, ...config }: Setup) {
  // Read once from the secure store, then kept in memory.
  let token: Promise<string | null> | undefined;
  const keep = async (value: string | null) => {
    token = Promise.resolve(value);
    await (value
      ? store.setItemAsync(place, value)
      : store.deleteItemAsync(place));
  };
  const client = createTransport({
    ...config,
    token: () => (token ??= store.getItemAsync(place)),
    signedOut: async () => {
      await keep(null);
      signedOut?.();
    },
  });
  const enter = async (path: string[], body: object) => {
    await keep(null);
    const answer = await client.json(["v1", ...path], app.signedIn, {
      method: "POST",
      body: { ...body, device },
      once: true,
    });
    if (answer.token) await keep(answer.token);
    // The token stays inside this module.
    return { user: answer.user, challenge: answer.challenge };
  };
  const at = (wid: string, ...rest: string[]) => [
    "v1",
    "workspaces",
    z.uuid().parse(wid),
    ...rest,
  ];
  const get = <T>(
    path: string[],
    schema: z.ZodType<T>,
    query?: Record<string, string | number | undefined>,
    signal?: AbortSignal,
  ) => client.json(path, schema, { query, signal });
  return {
    // For every route that has no function here yet.
    client,
    info: () => get(["v1", "app"], app.appInfo),
    signedIn: async () => !!(await (token ??= store.getItemAsync(place))),
    signIn: (email: string, password: string) =>
      enter(["sessions"], { email, password }),
    verify: (challenge: string, code: string, method?: "totp" | "backup") =>
      enter(["sessions", "verify"], { challenge, code, method }),
    // For people who use Google on the website. Pass the browser of
    // expo-web-browser and SHA-256 as base64 from expo-crypto.
    signInWithBrowser: async (
      browser: Browser,
      secret: {
        random: () => string;
        sha256: (text: string) => Promise<string>;
      },
      scheme = "growthpilot",
    ) => {
      const verifier = secret.random();
      const challenge = (await secret.sha256(verifier))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
      const { type, url } = await browser(
        client.origin + "/account?app=" + challenge,
        scheme + "://signin",
      );
      const code = /[?&]code=([a-f0-9]{64})(?:&|$)/.exec(url ?? "")?.[1];
      if (type !== "success" || !code) return null;
      return enter(["sessions", "browser"], { code, verifier });
    },
    session: () => get(["v1", "sessions", "current"], app.session),
    // Call it at every start, with the push token or null.
    updateDevice: (push: string | null) =>
      client.json(["v1", "sessions", "current", "device"], app.session, {
        method: "PUT",
        body: { ...device, push },
      }),
    devices: () => get(["v1", "sessions"], app.sessions),
    endDevice: (id: string) =>
      client.json(["v1", "sessions", id], done, { method: "DELETE" }),
    // Forgets the token even when the server cannot be reached.
    signOut: () =>
      client
        .json(["v1", "sessions", "current"], done, { method: "DELETE" })
        .then(
          () => undefined,
          () => undefined,
        )
        .then(() => keep(null)),
    workspaces: (q?: string, signal?: AbortSignal) =>
      get(["v1", "workspaces"], workspaceList, { q }, signal),
    // Whether the account may add a workspace, and whether that one is free.
    allowance: () => get(["v1", "account", "allowance"], allowance),
    brand: (wid: string, signal?: AbortSignal) =>
      get(at(wid, "brand"), brand, undefined, signal),
    reviseFact: (
      wid: string,
      id: string,
      revision: number,
      command: z.infer<typeof editFact>,
      key?: string,
    ) =>
      client.json(at(wid, "facts", z.uuid().parse(id)), revised, {
        method: "PATCH",
        body: editFact.parse(command),
        ifMatch: revision,
        key,
      }),
    monthlySales: (
      wid: string,
      month: string,
      segment: "B2B" | "B2C",
      signal?: AbortSignal,
    ) => get(at(wid, "sales", "monthly"), monthly, { month, segment }, signal),
    workflows: (wid: string, signal?: AbortSignal) =>
      get(at(wid, "journeys"), journeyBoard, undefined, signal),
    previewWorkflow: (
      wid: string,
      id: string,
      design: Design,
      signal?: AbortSignal,
    ) =>
      client.json(at(wid, "journeys"), journeyPreview, {
        method: "POST",
        body: workflowCommand.parse({ action: "preview", id, design }),
        signal,
        once: true,
      }),
    changeWorkflow: (
      wid: string,
      change: Exclude<z.infer<typeof workflowCommand>, { action: "preview" }>,
      key?: string,
    ) =>
      client.json(at(wid, "journeys"), journeyBoard, {
        method: "POST",
        body: workflowCommand.parse(change),
        key,
      }),
    workflowTasks: (wid: string, signal?: AbortSignal) =>
      get(at(wid, "journeys", "mine"), assignedTasks, undefined, signal),
    finishWorkflowTask: (
      wid: string,
      id: string,
      revision: number,
      key?: string,
    ) =>
      client.json(at(wid, "journeys", "mine"), assignedTasks, {
        method: "POST",
        body: {
          id: z.uuid().parse(id),
          revision: z.int().positive().parse(revision),
        },
        key,
      }),
    home: (wid: string) => get(at(wid, "home"), app.home),
    approvals: (
      wid: string,
      query: Page & { view?: "waiting" | "decided" } = {},
      signal?: AbortSignal,
    ) => get(at(wid, "approvals"), app.approvals, query, signal),
    approval: (wid: string, id: string) =>
      get(at(wid, "approvals", id), app.approval),
    // Pass the version of the item. A changed item answers 409.
    decide: (
      wid: string,
      command: Omit<z.infer<typeof decision>, "auth">,
      key?: string,
    ) =>
      client.json(at(wid, "reviews"), changed, {
        method: "POST",
        body: decision.parse(command),
        key,
      }),
    schedule: (wid: string, from: string, to: string) =>
      get(at(wid, "schedule"), app.schedule, { from, to }),
    notices: (wid: string, query: Page = {}) =>
      get(at(wid, "notices"), notices, query),
    // Without a list, all of them.
    readNotices: (wid: string, ids?: string[]) =>
      client.json(at(wid, "notices"), done, {
        method: "POST",
        body: { action: "read", ids },
      }),
    openTasks: (wid: string, query: Page = {}, signal?: AbortSignal) =>
      get(at(wid, "tasks", "open"), taskPage, query, signal),
    updateTask: (wid: string, command: z.infer<typeof taskStatus>) =>
      client.json(at(wid, "tasks", "status"), taskReceipt, {
        method: "POST",
        body: taskStatus.parse(command),
      }),
    // For <Image source={...}>. Ask for the width that the screen shows.
    picture: async (path: string, width: 320 | 640 | 1080) => ({
      uri: client.origin + path + "?width=" + width,
      headers: await client.signed(),
    }),
    // Opens the provider and collects the result. Pass
    // (url, back) => WebBrowser.openAuthSessionAsync(url, back).
    connect: async (
      path:
        ["facebook" | "google-search", string] | ["channels", string, string],
      browser: Browser,
      body: object = {},
      scheme = "growthpilot",
    ) => {
      const { url } = await client.json(
        ["v1", ...path, "start"],
        z.object({ url: z.string() }),
        { method: "POST", body },
      );
      const result = await browser(url, scheme + "://connect");
      const ticket = /[?&]ticket=([a-f0-9]{64})(?:&|$)/.exec(
        result.url ?? "",
      )?.[1];
      // The person closed the window.
      if (result.type !== "success" || !ticket) return null;
      return client.json(["v1", "connect"], app.connected, {
        method: "POST",
        body: { ticket },
      });
    },
  };
}
export type MobileApi = ReturnType<typeof mobileApi>;
