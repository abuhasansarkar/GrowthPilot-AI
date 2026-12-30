import type { Prisma } from "@prisma/client";
import type { Snapshot } from "../contracts/planner";
// The name people recognise: what the campaign was for and when it starts.
export function campaignTitle(value: Prisma.JsonValue) {
  const { brief, plan } = value as unknown as Partial<Snapshot>;
  const name = brief?.goal || plan?.service || "Untitled brief";
  return brief?.start ? name + " · " + brief.start : name;
}
