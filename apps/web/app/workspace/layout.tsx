import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { signIn } from "./sign-in";
import { Shell } from "./shell";
export default async function Layout({ children }: { children: ReactNode }) {
  const response = await fetch(process.env.API_URL + "/api/auth/status", {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  if (response.status === 401) await signIn();
  if (!response.ok) throw Error("Workspace session temporarily unavailable");
  const session = await response.json();
  if (!session?.user) await signIn();
  return (
    <Shell
      user={session.user}
      localInbox={
        process.env.APP_ENV === "local" && process.env.DEMO_ENABLED === "true"
      }
    >
      {children}
    </Shell>
  );
}
