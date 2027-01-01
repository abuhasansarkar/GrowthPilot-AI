import { notFound } from "next/navigation";
import { z } from "zod";
import { CustomerMailScreen } from "../screen";
export const metadata = { title: "Customer emails" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <CustomerMailScreen key={wid} wid={wid} />;
}
