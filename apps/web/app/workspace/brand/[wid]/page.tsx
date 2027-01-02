import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { z } from "zod";
import { HubScreen } from "../screen";
import type { Detail } from "../../../../../../packages/contracts/access";
import { signIn } from "../../sign-in";
export const metadata = { title: "Brand Hub" };
export default async function BrandPage({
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
  if (response.status === 401) await signIn();
  if (!response.ok) notFound();
  const { name, locale, role } = (await response.json()) as Detail;
  return <HubScreen key={wid} workspace={{ name, locale, role, id: wid }} />;
}
