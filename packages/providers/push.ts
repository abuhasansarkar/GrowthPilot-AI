import { z } from "zod";
// Expo passes a message on to Apple and Google.
// docs.expo.dev/push-notifications/sending-notifications, read on 2026-12-30.
type Env = Record<string, string | undefined>;
const host = "https://exp.host/--/api/v2/push/";
export const pushReady = (env: Env = process.env) =>
  env.PUSH_LIVE === "true" && !!env.EXPO_ACCESS_TOKEN?.trim();
export type Push = {
  to: string;
  title: string;
  body: string;
  data: Record<string, string | null>;
};
const outcome = z.object({
  status: z.enum(["ok", "error"]),
  id: z.string().optional(),
  details: z.object({ error: z.string().optional() }).nullish(),
});
export type Outcome = z.infer<typeof outcome>;
async function call(path: string, body: unknown) {
  const res = await fetch(host + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.EXPO_ACCESS_TOKEN,
    },
    body: JSON.stringify(body),
  });
  // The answer can repeat the message, so only the status is reported.
  if (!res.ok) throw Error("Expo push answered " + res.status);
  return res.json() as Promise<unknown>;
}
// One result for each message, in the same order. At most 100 messages.
export async function sendPush(messages: Push[]): Promise<Outcome[]> {
  const answer = await call(
    "send",
    messages.map((m) => ({
      ...m,
      sound: "default",
      channelId: "default",
      ttl: 86400,
    })),
  );
  const { data } = z.object({ data: z.array(outcome) }).parse(answer);
  if (data.length !== messages.length)
    throw Error("Expo push answered with a wrong number of results");
  return data;
}
// Tells about 15 minutes later whether Apple or Google accepted a message.
export async function pushReceipts(ids: string[]) {
  const answer = await call("getReceipts", { ids });
  return z.object({ data: z.record(z.string(), outcome) }).parse(answer).data;
}
