import { PrismaClient } from "@prisma/client";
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
