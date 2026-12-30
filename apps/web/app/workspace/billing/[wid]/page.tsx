import { z } from "zod";
import { notFound } from "next/navigation";
import { BillingScreen } from "../screen";
export const metadata = { title: "Billing" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <BillingScreen key={wid} id={wid} />;
}
