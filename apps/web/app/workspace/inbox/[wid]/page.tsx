import { z } from "zod";
import { notFound } from "next/navigation";
import { InboxScreen } from "../../inbox-screen";
export const metadata = { title: "Inbox" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (
    process.env.APP_ENV !== "local" ||
    process.env.DEMO_ENABLED !== "true" ||
    !z.uuid().safeParse(wid).success
  )
    notFound();
  return <InboxScreen key={wid} wid={wid} />;
}
