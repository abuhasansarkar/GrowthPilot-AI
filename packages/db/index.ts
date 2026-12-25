import { PrismaClient, type Prisma } from "@prisma/client";
export function transaction<T>(
  actor: string,
  id: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.actor',${actor},true),set_config('app.workspace_id',${id},true)`;
    if (id)
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id},0))::text`;
    return run(tx);
  });
}
export const db = new PrismaClient();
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
