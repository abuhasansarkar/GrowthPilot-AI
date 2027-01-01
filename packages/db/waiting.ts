import type { Prisma } from "@prisma/client";
import { firstRules, type WaitingRules } from "../contracts/waiting";
type Tx = Prisma.TransactionClient;
// People leave. A seat that is gone cannot take over anything.
export async function readRules(
  tx: Tx,
  workspace_id: string,
): Promise<WaitingRules> {
  const row = await tx.workspace_settings.findUnique({
    where: { workspace_id },
  });
  if (!row) return firstRules;
  const seat =
    row.backup_reviewer &&
    (await tx.memberships.count({
      where: {
        workspace_id,
        id: row.backup_reviewer,
        role: { in: ["owner", "reviewer"] },
      },
    }));
  return {
    remind: row.remind_days,
    backup: seat ? row.backup_reviewer : null,
    handover: row.backup_days,
  };
}
// False when the post was decided in the meantime or the seat is not allowed.
export async function giveReview(tx: Tx, review: string, seat: string) {
  const [row] = await tx.$queryRaw<
    { ok: boolean }[]
  >`SELECT hand_over_review(${review}::uuid,${seat}::uuid) AS ok`;
  return !!row?.ok;
}
