import Link from "next/link";
import { planName, warnDays } from "../../../../packages/contracts/billing";
import type { PlanState } from "../../../../packages/contracts/tools";
import { when } from "../../../../packages/ui/lib/when";
// Says on every page that the plan ends or has ended, and where to go on.
export function PlanBanner({
  plan,
  owner,
  timezone,
  href,
}: {
  plan: PlanState;
  owner: boolean;
  timezone: string;
  href: string;
}) {
  const { status, readonly, unstarted, renews, days } = plan;
  if (!owner)
    return readonly ? (
      <p className="banner warn mx-4 my-2" role="status">
        {unstarted
          ? "This workspace has no plan yet"
          : "The plan of this workspace has ended"}
        , so it is read only. The owner can choose a plan.
      </p>
    ) : null;
  const unpaid = status === "grace" && !readonly,
    ending = !readonly && !unpaid && !renews && days <= warnDays + 1;
  if (!readonly && !unpaid && !ending) return null;
  // The day alone is enough, and it is the day where the business is.
  const day = when(
    new Date(plan.ends).toLocaleDateString("en-CA", { timeZone: timezone }),
  );
  return (
    <p
      className={
        "banner mx-4 my-2 " +
        ((readonly && !unstarted) || unpaid ? "bad" : "warn")
      }
      role="status"
    >
      {unstarted
        ? "This workspace has no plan yet, so nothing can be made or published here."
        : readonly
          ? "Your " +
            planName(plan.name) +
            " has ended, so nothing new can be made or published. Everything you made is still here."
          : unpaid
            ? "The last payment did not go through. Update the card before " +
              day +
              " to keep the plan."
            : "Your " +
              planName(plan.name) +
              " ends on " +
              day +
              (plan.name === "trial"
                ? ". Choose a plan to keep working."
                : ". Renew it to keep working.")}{" "}
      <Link href={href} prefetch={false} className="font-semibold underline">
        {unpaid
          ? "Update the card"
          : ending && plan.name !== "trial"
            ? "Renew the plan"
            : "Choose a plan"}
      </Link>
    </p>
  );
}
