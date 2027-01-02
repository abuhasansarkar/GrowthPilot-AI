import { z } from "zod";
import { notFound } from "next/navigation";
import { offers } from "../../offers";
import { EmailScreen } from "../../email-screen";
export const metadata = { title: "Email follow-up" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success || !(await offers("followups")))
    notFound();
  return <EmailScreen key={wid} wid={wid} />;
}
