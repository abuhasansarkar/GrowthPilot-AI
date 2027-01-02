import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PlanScreen } from "../screen";
import type { Detail } from "../../../../../../packages/contracts/access";
import { signIn } from "../../sign-in";
export const metadata = { title: "Planner" };
export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ wid: string }>;
  searchParams: Promise<{ command?: string; idea?: string }>;
}) {
  const { wid } = await params,
    { command, idea } = await searchParams;
  if (!z.uuid().safeParse(wid).success) notFound();
  const response = await fetch(process.env.API_URL + "/v1/workspaces/" + wid, {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (response.status === 401) await signIn();
  if (!response.ok) notFound();
  const { name, locale, role, timezone } = (await response.json()) as Detail;
  return (
    <PlanScreen
      key={[wid, command, idea].join()}
      command={command?.slice(0, 3000)}
      ideaId={idea}
      workspace={{ name, locale, role, timezone, id: wid }}
    />
  );
}
