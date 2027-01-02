import { z } from "zod";
import { notFound } from "next/navigation";
import { offers } from "../../offers";
import { CrmScreen } from "../../crm-screen";
export const metadata = { title: "CRM webhook" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success || !(await offers("crm"))) notFound();
  return <CrmScreen key={wid} wid={wid} />;
}
