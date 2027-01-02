import { z } from "zod";
import { notFound } from "next/navigation";
import { offers } from "../../offers";
import { ReportsScreen } from "../../reports-screen";
export const metadata = { title: "Weekly reports" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success || !(await offers("reports")))
    notFound();
  return <ReportsScreen key={wid} wid={wid} />;
}
