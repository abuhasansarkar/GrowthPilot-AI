import { notFound } from "next/navigation";
import { z } from "zod";
import { AutomationScreen } from "../screen";
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <AutomationScreen key={wid} wid={wid} />;
}
