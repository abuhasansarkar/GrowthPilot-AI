import { notFound } from "next/navigation";
import { z } from "zod";
import { ReviewQueue } from "../queue";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<{ campaign?: string; slot?: string }>;
}) {
  const { wid } = await params,
    { campaign, slot } = await searchParams;
  if (
    !z.uuid().safeParse(wid).success ||
    (campaign && !z.uuid().safeParse(campaign).success)
  )
    notFound();
  return (
    <ReviewQueue
      key={wid + campaign}
      wid={wid}
      campaign={campaign}
      start={Number(slot) || 0}
    />
  );
}
