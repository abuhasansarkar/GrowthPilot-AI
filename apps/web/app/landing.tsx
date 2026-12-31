"use client";
import { useState } from "react";
import Link from "next/link";
import * as Select from "@radix-ui/react-select";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronDown,
  CircleCheckBig,
  Compass,
  ShieldCheck,
} from "lucide-react";
import type { Workspace } from "../../../packages/contracts";
import { plans } from "../../../packages/contracts/billing";
import { Button } from "../../../packages/ui/components/button";
import { en as t } from "./en";
import { texts, type Install } from "./install";
import { Start } from "./start";
import { channels as channelNames } from "../../../packages/contracts/planner";
import { get, Health } from "./live";
import { Questions, SiteFooter, SiteHeader } from "./site";
import { ChannelIcon } from "./workspace/ui";
import { channelName } from "../../../packages/contracts/website";
import { Coming } from "./coming";
const names = { harbor: "Harbor Wash", north: "North Studio" };
const icons = [Compass, CircleCheckBig, CalendarDays, ChartColumn];
export function Landing({ site }: { site: Install }) {
  const t = texts(site);
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <div className="public">
        <SiteHeader dark />
        <main>
          <section className="hero">
            <div className="wrap">
              <div className="hero-copy">
                <h1>{t.headline}</h1>
                <p>{t.intro}</p>
                <div className="row">
                  <Start site={site} className="btn-link accent" />
                  {site.live ? (
                    <Link className="btn-link quiet" href="/pricing">
                      See the plans
                    </Link>
                  ) : (
                    <a className="btn-link quiet" href="#demo">
                      See the demo
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
          <div className="wrap">
            {!site.live && <Demo />}
            <h2 className="big">{t.loop}</h2>
            <p className="sub">{t.loopText}</p>
            <div className="loop">
              {t.steps.map(([name, text], i) => {
                const Icon = icons[i]!;
                return (
                  <section key={name} className="card stack tight">
                    <Icon aria-hidden className="mb-1 size-6 text-primary" />
                    <h3 className="text-[17px]!">{name}</h3>
                    <p>{text}</p>
                  </section>
                );
              })}
            </div>
            <h2 className="big">{t.channels}</h2>
            <p className="sub">{t.channelsText}</p>
            {site.live ? <Reach names={site.publishes} /> : <Channels />}
            <section aria-label="Coming soon">
              <h2 className="big">Coming soon</h2>
              <p className="sub">
                Planned work. None of it is part of a plan today.
              </p>
              <Coming />
            </section>
            <h2 className="big">Plans</h2>
            <p className="sub">{t.plansText}</p>
            <div className="loop">
              {Object.entries(plans).map(([name, plan]) => (
                <section key={name} className="card">
                  <h3 className="text-[17px]! capitalize">{name}</h3>
                  <span className="price">
                    ${plan.price / 100}{" "}
                    <small>{plan.price ? "each month" : "to start"}</small>
                  </span>
                  <p>
                    {plan.credits} credits.{" "}
                    {t.pricing.fits[name as keyof typeof plans]}
                  </p>
                </section>
              ))}
            </div>
            <p className="mt-4">
              <Link className="link" href="/pricing">
                Compare plans and read how credits work
              </Link>
            </p>
            <h2 className="big mb-5!">Common questions</h2>
            <Questions items={t.questions} />
          </div>
        </main>
        <SiteFooter />
      </div>
    </QueryClientProvider>
  );
}
function Demo() {
  const [key, setKey] = useState<keyof typeof names>("harbor");
  const profile = useQuery({
    queryKey: [key],
    queryFn: () => get<Workspace>(key),
  });
  const p = profile.data;
  const values = [p?.service, p?.city, p?.cta, p?.timezone, p?.locale];
  return (
    <section id="demo" className="demo-panel" aria-label={t.demo}>
      <div className="row between mb-4">
        <div>
          <h2>{t.demo}</h2>
          <p className="meta flex items-center gap-1.5">
            <ShieldCheck size={15} aria-hidden />
            {t.disabled}
          </p>
        </div>
        <Select.Root
          value={key}
          onValueChange={(v) => setKey(v as keyof typeof names)}
        >
          <Select.Trigger aria-label="Workspace" className="picker">
            <Select.Value />
            <ChevronDown size={16} aria-hidden />
          </Select.Trigger>
          <Select.Portal>
            <Select.Content className="menu" position="popper" sideOffset={6}>
              <Select.Viewport>
                {Object.entries(names).map(([id, name]) => (
                  <Select.Item key={id} value={id}>
                    <Select.ItemText>{name}</Select.ItemText>
                    <Select.ItemIndicator>
                      <Check size={16} />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Viewport>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
      </div>
      <div className="cols halves">
        <div className="inset">
          <h3 className="mb-1 flex items-center gap-2">
            <BriefcaseBusiness size={17} className="text-primary" aria-hidden />
            {t.profile}
          </h3>
          {profile.isError ? (
            <div role="alert" className="stack tight">
              {t.unavailable}
              <Button
                className="justify-self-start"
                onClick={() => profile.refetch()}
              >
                {t.retry}
              </Button>
            </div>
          ) : (
            <dl className="facts">
              {t.fields.map((field, i) => (
                <div key={field}>
                  <dt>{field}</dt>
                  <dd>
                    {profile.isPending ? "Loading…" : (values[i] ?? t.empty)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <Health />
      </div>
    </section>
  );
}
function Reach({ names }: { names: string[] }) {
  return (
    <div className="loop">
      {channelNames.map((name) => (
        <div className="channel" key={name}>
          <ChannelIcon name={name} />
          {channelName(name)}
          <small>{names.includes(name) ? "publishes" : "export"}</small>
        </div>
      ))}
    </div>
  );
}
function Channels() {
  const channels = useQuery({
    queryKey: ["destinations"],
    queryFn: () => get<{ name: string; mode: string }[]>("destinations"),
  });
  if (channels.isError)
    return <Button onClick={() => channels.refetch()}>{t.retry}</Button>;
  return (
    <div className="loop" aria-busy={channels.isPending}>
      {channels.isPending &&
        Array.from({ length: 7 }, (_, i) => (
          <div className="channel ghost" key={i} aria-hidden />
        ))}
      {channels.data?.map(({ name, mode }) => (
        <div className="channel" key={name}>
          <ChannelIcon name={name} />
          {name}
          <small>{mode}</small>
        </div>
      ))}
    </div>
  );
}
