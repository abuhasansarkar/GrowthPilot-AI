import { notFound } from "next/navigation";
import { z } from "zod";
import { EconomicsScreen } from "../../economics-screen";
export const metadata = { title: "Ad costs" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <EconomicsScreen key={wid} wid={wid} />;
}
