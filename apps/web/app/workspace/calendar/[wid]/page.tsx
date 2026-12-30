import { notFound } from "next/navigation";
import { z } from "zod";
import { statuses } from "../../../../../../packages/contracts/calendar";
import { CalendarScreen } from "../screen";
export const metadata = { title: "Calendar" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { wid } = await params,
    query = await searchParams;
  if (!z.uuid().safeParse(wid).success) notFound();
  const pick = (name: string, shape: z.ZodType<string>) =>
    shape.safeParse(query[name]).data;
  const start = {
    view: pick("view", z.string()),
    status: pick("status", z.enum(statuses)),
    date: pick("date", z.iso.date()),
    item: pick("item", z.uuid()),
  };
  return (
    <CalendarScreen key={wid + JSON.stringify(start)} wid={wid} start={start} />
  );
}
