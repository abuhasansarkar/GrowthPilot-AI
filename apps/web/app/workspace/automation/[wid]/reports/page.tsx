import { z } from "zod";
import { notFound } from "next/navigation";
import { ReportsScreen } from "../../reports-screen";
export const metadata = { title: "Weekly reports" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (process.env.APP_ENV !== "local" || !z.uuid().safeParse(wid).success)
    notFound();
  return <ReportsScreen key={wid} wid={wid} />;
}
