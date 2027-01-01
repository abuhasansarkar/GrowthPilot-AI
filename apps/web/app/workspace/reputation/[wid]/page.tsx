import { z } from "zod";
import { notFound } from "next/navigation";
import { ReputationScreen } from "../screen";
export const metadata = { title: "Google reviews" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <ReputationScreen key={wid} wid={wid} />;
}
