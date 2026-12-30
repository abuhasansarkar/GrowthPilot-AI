import { install } from "../install";
import { AccountForm } from "./form";
export const metadata = { title: "Sign in" };
export default function Account() {
  const { live, invite, support } = install();
  return <AccountForm live={live} invite={live && invite} support={support} />;
}
