import { notFound } from "next/navigation";
import { z } from "zod";
import { OutcomeScreen } from "../../outcome-screen";
export const metadata = { title: "Marketing performance" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <OutcomeScreen key={wid} wid={wid} />;
}
