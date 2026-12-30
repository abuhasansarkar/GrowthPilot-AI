import { notFound } from "next/navigation";
import { z } from "zod";
import { AdScreen } from "../../ad-screen";
export const metadata = { title: "Ad previews" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <AdScreen key={wid} wid={wid} />;
}
