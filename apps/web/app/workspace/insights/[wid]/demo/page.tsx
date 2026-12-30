import { notFound } from "next/navigation";
import { z } from "zod";
import { DemoSite } from "../../demo";
export const metadata = { title: "Demo website" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <DemoSite wid={wid} />;
}
