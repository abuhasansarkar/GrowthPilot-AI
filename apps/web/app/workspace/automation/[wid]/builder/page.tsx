import { notFound } from "next/navigation";
import { z } from "zod";
import { JourneyScreen } from "../../journey-screen";
export const metadata = { title: "Workflow builder" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <JourneyScreen key={wid} wid={wid} />;
}
