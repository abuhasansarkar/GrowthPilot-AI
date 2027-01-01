import { notFound } from "next/navigation";
import { z } from "zod";
import { GoogleScreen } from "../../google-screen";
export const metadata = { title: "Your Google profile" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <GoogleScreen key={wid} wid={wid} />;
}
