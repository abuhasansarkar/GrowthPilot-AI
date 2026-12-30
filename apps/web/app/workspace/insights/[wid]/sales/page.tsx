import { notFound } from "next/navigation";
import { z } from "zod";
import { SalesScreen } from "../../sales-screen";
export const metadata = { title: "Sales CRM" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <SalesScreen key={wid} wid={wid} />;
}
