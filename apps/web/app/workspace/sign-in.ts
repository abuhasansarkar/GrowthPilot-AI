import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signInAt } from "../../../../packages/contracts/access";
// After the sign-in the person is back on the page of the link.
export async function signIn(): Promise<never> {
  redirect(signInAt((await headers()).get("x-page")));
}
