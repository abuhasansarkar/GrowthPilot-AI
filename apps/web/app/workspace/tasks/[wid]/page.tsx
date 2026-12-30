import { notFound } from "next/navigation";
import { z } from "zod";
import { TaskScreen } from "../screen";
export const metadata = { title: "Tasks" };
export default async function Page({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  return <TaskScreen key={wid} wid={wid} />;
}
