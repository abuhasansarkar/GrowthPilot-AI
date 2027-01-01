import { ServiceUnavailableException } from "@nestjs/common";
import { settle, type Facts } from "../providers/stripe";
import { applyPaid, billingRow } from "./billing";
import { asOwner } from "./delivery";
// Brings a workspace in line with what Stripe says now. Two messages can be
// handled at the same moment, so an answer that was read before another change is
// read again.
export async function follow(
  workspace: string,
  id: string,
  action: string,
  read: () => Promise<Facts | null>,
) {
  for (let turn = 0; turn < 5; turn++) {
    const { sequence } = await asOwner(workspace, (tx) =>
      billingRow(tx, workspace),
    );
    const facts = await read();
    if (facts?.workspace !== workspace) return "ignored";
    const result = await asOwner(workspace, (tx) =>
      applyPaid(
        tx,
        workspace,
        id,
        (old, link, recorded) => settle(old, facts, id, action, link, recorded),
        sequence,
      ),
    );
    if (result !== "stale") return result;
  }
  // Stripe sends the message again later.
  throw new ServiceUnavailableException("Billing is busy. Try again shortly.");
}
export const saveCustomer = (
  workspace: string,
  stripe_customer: string,
  old: string | null,
) =>
  asOwner(workspace, async (tx) => {
    const row = await billingRow(tx, workspace);
    // Another click may have been faster.
    if (row.stripe_customer && row.stripe_customer !== old)
      return row.stripe_customer;
    await tx.subscriptions.update({
      where: { workspace_id: workspace },
      data: { stripe_customer },
    });
    return stripe_customer;
  });
