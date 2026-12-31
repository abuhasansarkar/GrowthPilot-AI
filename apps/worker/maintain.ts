import { db } from "../../packages/db";
import { renewChannels } from "../../packages/db/channels";
import { report } from "../../packages/providers/errors";
type Result = {
  erased: string[];
  invitations: number;
  sessions: number;
} | null;
// Erases workspaces whose waiting time is over and removes expired sign-in data.
export async function maintain() {
  const [row] = await db.$queryRaw<
    { result: Result }[]
  >`SELECT maintain() AS result`;
  const result = row?.result ?? null;
  for (const workspace of result?.erased ?? [])
    console.info(JSON.stringify({ event: "workspace_erased", workspace }));
  return result;
}
export function maintainHourly() {
  const run = () => {
    void maintain().catch((e: unknown) => report(e, "maintain"));
    void renewChannels().catch((e: unknown) => report(e, "channels"));
  };
  const first = setTimeout(run, 30000),
    timer = setInterval(run, 3600000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
