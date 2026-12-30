import { z } from "zod";
import { notFound } from "next/navigation";
import { CrmScreen } from "../../crm-screen";
export const metadata = { title: "CRM webhook" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (process.env.APP_ENV !== "local" || !z.uuid().safeParse(wid).success)
    notFound();
  return <CrmScreen key={wid} wid={wid} />;
}
