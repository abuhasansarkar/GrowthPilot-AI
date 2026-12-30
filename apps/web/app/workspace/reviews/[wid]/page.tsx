import { notFound } from "next/navigation";
import { z } from "zod";
import { ReviewQueue } from "../queue";
export const metadata = { title: "Approvals" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { wid } = await params,
    { campaign, slot, item, status, channel, view } = await searchParams;
  if (
    !z.uuid().safeParse(wid).success ||
    (campaign && !z.uuid().safeParse(campaign).success)
  )
    notFound();
  return (
    <ReviewQueue
      key={[wid, campaign, item, status, channel, view].join()}
      wid={wid}
      campaign={campaign}
      start={Number(slot) || 0}
      first={{ item, status, channel, view }}
    />
  );
}
