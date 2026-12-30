import type { Prisma } from "@prisma/client";
import { book, type Book } from "../contracts/sales";
import { campaignTitle } from "./campaigns";
type Tx = Prisma.TransactionClient;
export async function read(
  tx: Tx,
  workspace_id: string,
  withCampaigns = true,
): Promise<Book> {
  const where = { workspace_id };
  const customers = await tx.sales_customers.findMany({
    where,
    omit: { workspace_id: true },
    orderBy: { name: "asc" },
  });
  const contacts = await tx.followup_contacts.findMany({
    where: { workspace_id, withdrawn_at: { not: null } },
    select: { email: true },
  });
  const blocked = new Set(
    [...contacts, ...customers.filter((c) => c.blocked)]
      .map((c) => c.email)
      .filter(Boolean),
  );
  const sales = await tx.sales_deals.findMany({
    where,
    omit: { workspace_id: true },
    orderBy: { ref: "asc" },
  });
  const entries = await tx.sales_entries.findMany({
    where,
    omit: { workspace_id: true },
    orderBy: [{ day: "asc" }, { ref: "asc" }],
  });
  const campaigns = !withCampaigns
    ? []
    : await tx.campaigns.findMany({
        where,
        select: { id: true, snapshot: true },
        orderBy: { updated_at: "desc" },
      });
  return book.parse({
    customers: customers.map((c) =>
      c.email && blocked.has(c.email) ? { ...c, blocked: true, due: null } : c,
    ),
    sales: sales.map((s) => ({ ...s, value: Number(s.value) })),
    entries: entries.map((e) => ({ ...e, amount: Number(e.amount) })),
    campaigns: campaigns.map((c) => ({
      id: c.id,
      title: campaignTitle(c.snapshot),
    })),
  });
}
