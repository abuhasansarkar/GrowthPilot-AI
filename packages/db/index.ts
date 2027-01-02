import { PrismaClient, type Prisma } from "@prisma/client";
// Changes in one workspace wait for each other. Pages that only read wait for a
// change, but not for each other.
export function transaction<T>(
  actor: string,
  id: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
  reading = false,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.actor',${actor},true),set_config('app.workspace_id',${id},true)`;
    if (id && reading)
      await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${id},0))::text`;
    else if (id)
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id},0))::text`;
    return run(tx);
  });
}
// In a busy moment a page waits for a free connection a little longer.
export const db = new PrismaClient({ transactionOptions: { maxWait: 5000 } });
export function readWorkspace(id: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.workspace_id',${id},true)`;
    return tx.workspace.findFirst({
      select: {
        name: true,
        timezone: true,
        locale: true,
        city: true,
        service: true,
        cta: true,
      },
    });
  });
}
