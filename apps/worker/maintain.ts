import { db } from "../../packages/db";
import { renewChannels } from "../../packages/db/channels";
import { cleanRequests } from "../../packages/db/leads";
import { sweepPictures } from "../../packages/db/pictures";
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
    // The files of a workspace go right after the workspace itself.
    void maintain()
      .catch((e: unknown) => report(e, "maintain"))
      .then(() => sweepPictures())
      .catch((e: unknown) => report(e, "pictures"));
    void cleanRequests().catch((e: unknown) => report(e, "quote requests"));
    void renewChannels().catch((e: unknown) => report(e, "channels"));
  };
  const first = setTimeout(run, 30000),
    timer = setInterval(run, 3600000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
