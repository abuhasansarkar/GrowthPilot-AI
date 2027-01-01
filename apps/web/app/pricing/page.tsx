import { Check } from "lucide-react";
import { plans, trialDays, usd } from "../../../../packages/contracts/billing";
import { channels } from "../../../../packages/contracts/planner";
import { install, texts } from "../install";
import { Start } from "../start";
import { Questions, Site } from "../site";
export const metadata = { title: "Pricing" };
const list = Object.entries(plans);
export default function Pricing() {
  const site = install(),
    t = texts(site);
  const rows: [string, (plan: (typeof list)[number]) => string][] = [
    ["Price each month", ([, p]) => (p.price ? usd(p.price) : "Free")],
    [
      "Credits",
      ([name, p]) =>
        p.credits +
        (name === "trial" ? ` for ${trialDays} days` : " each month"),
    ],
    [
      "Workspaces",
      ([name]) => (name === "trial" ? "One" : "Each has its own plan"),
    ],
    ["Channels", () => "All " + channels.length],
    ["Team members and reviewers", () => "Included"],
  ];
  return (
    <Site title={t.pricing.title} intro={t.pricing.intro}>
      <div className="loop">
        {list.map(([name, plan]) => (
          <section key={name} className="card stack">
            <div>
              <h2 className="capitalize">{name}</h2>
              <span className="price">
                {plan.price ? usd(plan.price).replace(".00", "") : "$0"}{" "}
                <small>
                  {plan.price ? "each month" : `for ${trialDays} days`}
                </small>
              </span>
              <p>{t.pricing.fits[name as keyof typeof plans]}</p>
            </div>
            <Start
              site={site}
              className={"btn-link" + (name === "trial" ? " primary" : "")}
              label={
                name === "trial"
                  ? "Create your workspace"
                  : "Start with a trial"
              }
            />
          </section>
        ))}
      </div>
      <p className="hint mt-3">{t.plansText}</p>
      <h2 className="big">Compare the plans</h2>
      <p className="sub">{t.pricing.same}</p>
      <div
        className="card scroll"
        tabIndex={0}
        role="region"
        aria-label="Plan comparison"
      >
        <table className="table compare">
          <thead>
            <tr>
              <th scope="col">What you get</th>
              {list.map(([name]) => (
                <th scope="col" key={name} className="capitalize">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, value]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {list.map((plan) => (
                  <td key={plan[0]}>{value(plan)}</td>
                ))}
              </tr>
            ))}
            {t.pricing.included.map((name) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {list.map(([plan]) => (
                  <td key={plan}>
                    <Check
                      size={17}
                      aria-label="Included"
                      className="ml-auto text-primary"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="big mb-5!">Questions about pricing</h2>
      <Questions items={t.pricing.questions} />
    </Site>
  );
}
