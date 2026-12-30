import { notFound } from "next/navigation";
import { z } from "zod";
import { IdeasScreen } from "../screen";
export const metadata = { title: "Ideas" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<{ idea?: string }>;
}) {
  const { wid } = await params,
    { idea } = await searchParams;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <IdeasScreen key={wid + idea} wid={wid} first={idea} />;
}
