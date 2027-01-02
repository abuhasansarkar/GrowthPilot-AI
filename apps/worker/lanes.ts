import type { Task } from "./tasks";
// Tasks of one business run one after another. A slow answer for one business does
// not hold up the others. Customer emails share one limit for the hour, so they all
// stay in one line.
export const laneOf = (t: Pick<Task, "kind" | "workspace">) =>
  t.kind === "news" ? "news" : t.workspace;
export async function inLanes<T extends Pick<Task, "kind" | "workspace">>(
  tasks: T[],
  run: (task: T) => Promise<unknown>,
  width = 4,
) {
  const groups = new Map<string, T[]>();
  for (const t of tasks)
    groups.set(laneOf(t), [...(groups.get(laneOf(t)) ?? []), t]);
  const lanes = [...groups.values()];
  await Promise.all(
    Array.from({ length: Math.min(width, lanes.length) }, async () => {
      for (let lane = lanes.shift(); lane; lane = lanes.shift())
        for (const task of lane) await run(task);
    }),
  );
}
