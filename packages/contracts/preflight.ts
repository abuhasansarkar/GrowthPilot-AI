import type { Delivery } from "./review";
export type DeliveryCheck = {
  status?: Delivery["status"];
  overdue: boolean;
  approved: boolean;
  unresolved: number;
  bound: boolean;
  simulated: boolean;
  connected: boolean;
  enabled: boolean;
  draftOnly: boolean;
};
export function deliveryGuidance(x: DeliveryCheck) {
  const route = !x.bound
    ? "Export only"
    : x.simulated
      ? "Simulation"
      : x.draftOnly
        ? "Draft only"
        : "External destination";
  const next = () => {
    if (x.status === "published")
      return "Delivery recorded. Check the receipt before taking further action.";
    if (x.status === "sending" && !x.overdue)
      return "Delivery in progress. Wait for the receipt.";
    if (x.overdue || x.status === "uncertain" || x.status === "conflict")
      return "Check the destination for an existing copy before resolving this delivery. Do not retry yet.";
    if (x.unresolved) return "Resolve open review comments first.";
    if (!x.approved) return "This version needs approval before delivery.";
    if (!x.bound)
      return "Export the approved content or submit a new version with a destination.";
    if (!x.connected)
      return "Check the connection for the approved destination. A different account needs a new review.";
    if (!x.enabled) return "Sending is disabled for this destination.";
    if (x.status === "paused")
      return "Read the pause reason and check the destination before resuming.";
    if (x.draftOnly && x.status === "draft")
      return "The draft exists. Finish review on the staging site.";
    if (x.draftOnly) return "Only a draft can be created on this staging site.";
    if (x.simulated)
      return "This action runs locally. No public post will be created.";
    return "Confirm the approved destination and current permissions before sending.";
  };
  return { route, step: next() };
}
