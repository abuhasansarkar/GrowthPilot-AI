import { z } from "zod";
import { notFound } from "next/navigation";
import { LeadsScreen } from "../screen";
export const metadata = { title: "Quote requests" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <LeadsScreen key={wid} wid={wid} />;
}
