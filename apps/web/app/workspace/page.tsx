import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Dashboard } from "./dashboard";
export default async function Workspace() {
  const response = await fetch(process.env.API_URL + "/api/auth/status", {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  const session = response.ok ? await response.json() : null;
  if (!session?.user) redirect("/account");
  return <Dashboard user={session.user} />;
}
