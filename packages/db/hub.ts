import type { Prisma } from "@prisma/client";
import type { PageResult } from "../providers/crawl";
export const active = ["queued", "running"];
export const changed = () => ({
  updated_at: new Date(),
  revision: { increment: 1 },
});
export async function saveSources(
  tx: Prisma.TransactionClient,
  workspace_id: string,
  run_id: string,
  results: PageResult[],
) {
  for (const { facts, ...result } of results) {
    const page = await tx.pages.create({
      data: {
        workspace_id,
        run_id,
        url: result.url,
        depth: result.depth,
        reason: result.reason,
        checksum: result.checksum,
      },
    });
    if (!result.reason && facts.length)
      await tx.brand_facts.createMany({
        skipDuplicates: true,
        data: facts.map(({ field, value }) => ({
          workspace_id,
          page_id: page.id,
          field,
          value,
          original: value,
        })),
      });
  }
}
export function expireRuns(tx: Prisma.TransactionClient, workspace_id: string) {
  return tx.crawl_runs.updateMany({
    where: {
      workspace_id,
      status: { in: active },
      updated_at: { lt: new Date(Date.now() - 120000) },
    },
    data: {
      status: "failed",
      reason: "Scan expired. Check the worker and retry.",
      ...changed(),
    },
  });
}
