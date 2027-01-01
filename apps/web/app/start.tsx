import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Install } from "./install";
// With invited sign-up, a form that refuses everyone would be a dead end.
export function Start({
  site,
  className,
  label = "Start free for 7 days",
}: {
  site: Install;
  className: string;
  label?: string;
}) {
  const closed = site.live && site.invite;
  if (closed && site.support)
    return (
      <a
        className={className}
        href={"mailto:" + site.support + "?subject=GrowthPilot%20access"}
      >
        Request access <ArrowRight size={17} aria-hidden />
      </a>
    );
  return (
    <Link className={className} href={closed ? "/account" : "/account?signup"}>
      {closed ? "Sign in" : label} <ArrowRight size={17} aria-hidden />
    </Link>
  );
}
