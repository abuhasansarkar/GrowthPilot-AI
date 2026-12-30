import { notFound } from "next/navigation";
import { z } from "zod";
import { Library } from "../library";
export const metadata = { title: "Content Studio" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <Library key={wid} wid={wid} />;
}
