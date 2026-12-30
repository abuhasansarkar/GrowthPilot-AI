import { z } from "zod";
import { notFound } from "next/navigation";
import { EmailScreen } from "../../email-screen";
export const metadata = { title: "Email follow-up" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (process.env.APP_ENV !== "local" || !z.uuid().safeParse(wid).success)
    notFound();
  return <EmailScreen key={wid} wid={wid} />;
}
