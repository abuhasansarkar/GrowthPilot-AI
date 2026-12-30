import { notFound } from "next/navigation";
import { z } from "zod";
import { PilotScreen } from "../../pilot-screen";
export const metadata = { title: "Client pilot" };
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
  return <PilotScreen key={wid} wid={wid} />;
}
