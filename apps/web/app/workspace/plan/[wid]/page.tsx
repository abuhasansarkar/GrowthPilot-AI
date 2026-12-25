import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { PlanScreen } from "../screen";
import type { Detail } from "../../../../../../packages/contracts/access";
export default async function PlanPage({
  params,
}: {
  params: Promise<{ wid: string }>;
}) {
  const { wid } = await params;
  if (!z.uuid().safeParse(wid).success) notFound();
  const response = await fetch(process.env.API_URL + "/v1/workspaces/" + wid, {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (response.status === 401) redirect("/account");
  if (!response.ok) notFound();
  const { name, locale, role, timezone } = (await response.json()) as Detail;
  return (
    <PlanScreen
      key={wid}
      workspace={{ name, locale, role, timezone, id: wid }}
    />
  );
}
