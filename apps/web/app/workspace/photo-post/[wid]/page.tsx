import { z } from "zod";
import { notFound } from "next/navigation";
import { PhotoPostScreen } from "../screen";
export const metadata = { title: "Photo to post" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <PhotoPostScreen key={wid} wid={wid} />;
}
