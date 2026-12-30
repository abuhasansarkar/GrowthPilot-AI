import { notFound } from "next/navigation";
import { z } from "zod";
import { ReportScreen } from "../screen";
export const metadata = { title: "Client reports" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <ReportScreen key={wid} wid={wid} />;
}
