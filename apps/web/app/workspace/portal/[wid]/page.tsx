import { notFound } from "next/navigation";
import { z } from "zod";
import { PortalScreen } from "../screen";
export const metadata = { title: "Client portal" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<{ item?: string }>;
}) {
  const { wid } = await params,
    { item } = await searchParams;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <PortalScreen key={wid + item} wid={wid} first={item} />;
}
