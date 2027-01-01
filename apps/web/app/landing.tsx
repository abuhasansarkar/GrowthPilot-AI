"use client";
import { useState } from "react";
import * as Select from "@radix-ui/react-select";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import type { Workspace } from "../../../packages/contracts";
import { plans, trialDays } from "../../../packages/contracts/billing";
import { channels as channelNames } from "../../../packages/contracts/planner";
import { channelName } from "../../../packages/contracts/website";
import { Button } from "../../../packages/ui/components/button";
import { Coming } from "./coming";
import { en as t } from "./en";
import { texts, type Install } from "./install";
import "@fontsource-variable/archivo/wdth.css";
import css from "./landing/landing.module.css";
import {
  Board,
  Last,
  More,
  Recorded,
  Rules,
  Screens,
} from "./landing/sections";
import { Story } from "./landing/story";
import { Top } from "./landing/top";
import { get, Health } from "./live";
import { Questions, SiteFooter } from "./site";
import { Start } from "./start";
const names = { harbor: "Harbor Wash", north: "North Studio" };
export function Landing({ site }: { site: Install }) {
  const t = texts(site),
    home = t.home;
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <div className={"public " + css.page}>
        <Top site={site} />
        <main id="content" tabIndex={-1}>
          <Story site={site} title={t.headline} intro={t.intro} />
          <div className={css.day} id="record">
            <Recorded />
            <section className={css.channels} id="channels">
              <div className={css.text}>
                <h2>{t.channels}</h2>
                <p>{t.channelsText}</p>
              </div>
              {site.live ? (
                <Board
                  rows={channelNames.map((name) => ({
                    name,
                    label: channelName(name),
                    status: site.publishes.includes(name)
                      ? "publishes"
                      : "export",
                  }))}
                />
              ) : (
                <Channels />
              )}
            </section>
            <Screens />
          </div>
          <Rules />
          <div className={css.calm}>
            <section className={css.plans}>
              <div className={css.text}>
                <h2>{home.plans}</h2>
                <p>{t.plansText}</p>
              </div>
              <div className={css.prices}>
                {Object.entries(plans).map(([name, plan]) => (
                  <div key={name} data-best={name === "agency" || undefined}>
                    <h3>{name}</h3>
                    <p className={css.price}>
                      ${plan.price / 100}{" "}
                      <small>
                        {plan.price ? "each month" : `for ${trialDays} days`}
                      </small>
                    </p>
                    <p>
                      <b>{plan.credits} credits.</b>{" "}
                      {t.pricing.fits[name as keyof typeof plans]}
                    </p>
                  </div>
                ))}
              </div>
              <div className={css.actions}>
                <Start site={site} className={css.solid!} />
                <More href="/pricing">{home.compare}</More>
              </div>
            </section>
            <section className={css.faq}>
              <h2>{home.faq}</h2>
              <Questions items={t.questions} />
            </section>
            <section className={css.soon} aria-label="Coming soon">
              <div className={css.text}>
                <h2>Coming soon</h2>
                <p>{home.soon}</p>
              </div>
              <Coming />
            </section>
            {!site.live && <Demo />}
          </div>
          <Last>
            <div className={css.actions}>
              <Start site={site} className={css.go!} />
            </div>
          </Last>
        </main>
        <div className={css.foot}>
          <SiteFooter />
        </div>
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
function Channels() {
  const channels = useQuery({
    queryKey: ["destinations"],
    queryFn: () => get<{ name: string; mode: string }[]>("destinations"),
  });
  if (channels.isError)
    return <Button onClick={() => channels.refetch()}>{t.retry}</Button>;
  if (!channels.data) return <div className={css.board} aria-busy data-empty />;
  return (
    <Board
      rows={channels.data.map(({ name, mode }) => ({
        name: name.replace(" Page", ""),
        label: name,
        status: mode,
      }))}
    />
  );
}
