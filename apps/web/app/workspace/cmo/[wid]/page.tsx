import { notFound } from "next/navigation";
import { z } from "zod";
import { CmoScreen } from "../screen";
export const metadata = { title: "CMO desk" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <CmoScreen key={wid} wid={wid} />;
}
