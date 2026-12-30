import { notFound } from "next/navigation";
import { z } from "zod";
import { Editor } from "../../editor";
export const metadata = { title: "Content Studio" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string; cid: string }>;
}) {
  const { wid, cid } = await params;
  if (!z.uuid().safeParse(wid).success || !z.uuid().safeParse(cid).success)
    notFound();
  return <Editor wid={wid} cid={cid} />;
}
