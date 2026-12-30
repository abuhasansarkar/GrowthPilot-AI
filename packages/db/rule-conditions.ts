import type { Prisma } from "@prisma/client";
import { checkConditions, type RuleConditions } from "../contracts/agency";

type Stored = {
  review_limit: number | null;
  wait_for_changes: boolean;
  respect_pause: boolean;
};
export const conditionsOf = (rule: Stored): RuleConditions => ({
  reviewLimit: rule.review_limit,
  waitForChanges: rule.wait_for_changes,
  respectPause: rule.respect_pause,
});
export const conditionColumns = (input?: RuleConditions): Stored => ({
  review_limit: input?.reviewLimit ?? null,
  wait_for_changes: input?.waitForChanges ?? false,
  respect_pause: input?.respectPause ?? false,
});
// Call inside the workspace transaction. Re-read on each execution, including manual runs.
export async function evaluateRule(
  tx: Prisma.TransactionClient,
  workspace_id: string,
  reviewer: string,
  campaign_id: string,
  settings: RuleConditions,
) {
  const pending =
    settings.reviewLimit === null
      ? 0
      : await tx.reviews.count({
          where: { workspace_id, reviewer, state: "in_review" },
        });
  const changes = settings.waitForChanges
    ? await tx.reviews.count({
        where: { workspace_id, campaign_id, state: "changes_requested" },
      })
    : 0;
  const paused =
    settings.respectPause &&
    !!(
      await tx.delivery_controls.findUnique({
        where: { workspace_id },
        select: { paused: true },
      })
    )?.paused;
  return checkConditions(settings, { pending, changes, paused });
}
