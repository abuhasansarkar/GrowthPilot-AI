import type { Prisma } from "@prisma/client";
import {
  growthArchive,
  growthTables,
  type GrowthArchive,
  type GrowthTable,
} from "../contracts/growth-archive";
type Tx = Prisma.TransactionClient;
type Reader = { findMany(args: object): Promise<object[]> };
const plain = (_: string, value: unknown) =>
  typeof value === "bigint" ? Number(value) : value;
export async function readGrowth(
  tx: Tx,
  workspace_id: string,
): Promise<GrowthArchive> {
  const tables: Record<string, object[]> = {};
  for (const name of Object.keys(growthTables) as GrowthTable[]) {
    const fields = Object.keys(growthTables[name].shape);
    tables[name] = await (tx[name] as unknown as Reader).findMany({
      where: { workspace_id },
      select: Object.fromEntries(fields.map((field) => [field, true])),
      orderBy: { [fields[0]!]: "asc" },
    });
  }
  return growthArchive.parse(
    JSON.parse(
      JSON.stringify(
        { version: 1, workspace_id, generated: new Date(), tables },
        plain,
      ),
    ),
  );
}
