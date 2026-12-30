"use client";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import type { Portfolio } from "../../../../../packages/contracts/office";
import { usd } from "../../../../../packages/contracts/strategy";
import { when } from "../../../../../packages/ui/lib/when";
import { Empty, Loading, PageHead, Pill } from "../ui";
import { Messages, useResource } from "../resource";
const count = (n: number, one: string, many = one + "s") =>
  n + " " + (n === 1 ? one : many);
export function PortfolioScreen() {
  const view = useResource<Portfolio>("/v1/portfolio");
  const { data } = view;
  const clients = [...(data?.clients ?? [])].sort(
    (a, b) =>
      b.risks.length - a.risks.length ||
      b.overdue - a.overdue ||
      b.waiting - a.waiting ||
      a.name.localeCompare(b.name),
  );
  return (
    <main className="page stack">
      <PageHead title="Portfolio">
        Every workspace you own, with the ones that need you first.
      </PageHead>
      <Messages {...view} retry={() => void view.load()} />
      {!data && !view.error && <Loading />}
      {data && !clients.length && (
        <Empty title="You do not own a workspace" icon={BriefcaseBusiness}>
          <Link className="btn-link" href="/workspace">
            Go to Home
          </Link>
        </Empty>
      )}
      <ul className="stack">
        {clients.map((c) => (
          <li key={c.id} className="card stack">
            <div className="row between">
              <h2>{c.name}</h2>
              <Pill tone={c.risks.length ? "bad" : "good"}>
                {c.risks.length ? count(c.risks.length, "risk") : "No risk"}
              </Pill>
            </div>
            {!!c.risks.length && (
              <ul className="stack tight">
                {c.risks.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            <dl className="fields grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
              {(
                [
                  ["Net sales this month", c.net === null ? "—" : usd(c.net)],
                  ["Marketing spend", c.spend === null ? "—" : usd(c.spend)],
                  ["Leads, 28 days", c.leads ?? "—"],
                  ["Visits, 28 days", c.visits ?? "—"],
                  [
                    "Goals",
                    [
                      c.goals.good && c.goals.good + " on pace",
                      c.goals.behind && c.goals.behind + " behind",
                      c.goals.missed && c.goals.missed + " missed",
                    ]
                      .filter(Boolean)
                      .join(", ") || "None",
                  ],
                  [
                    "Last report",
                    c.report ? when(c.report.slice(0, 10)) : "None",
                  ],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <dt className="meta">{name}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="row">
              <Link className="btn-link" href={"/workspace/cmo/" + c.id}>
                Open CMO desk <ArrowRight size={16} aria-hidden />
              </Link>
              {!!c.waiting && (
                <Link className="link" href={"/workspace/reviews/" + c.id}>
                  {count(c.waiting, "approval")} waiting
                </Link>
              )}
              {!!c.overdue && (
                <Link className="link" href={"/workspace/tasks/" + c.id}>
                  {count(c.overdue, "overdue task")}
                </Link>
              )}
              <Link className="link" href={"/workspace/calendar/" + c.id}>
                {count(c.upcoming, "post")} this week
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {!!data?.more && (
        <p className="hint">
          The first 20 workspaces are shown. {data.more} more are in the
          workspace menu.
        </p>
      )}
    </main>
  );
}
