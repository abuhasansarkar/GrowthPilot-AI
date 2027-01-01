import { notFound } from "next/navigation";
import { z } from "zod";
import { SourcesScreen } from "../../sources-screen";
export const metadata = { title: "Where customers came from" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <SourcesScreen key={wid} wid={wid} />;
}
