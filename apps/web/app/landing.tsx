"use client";
import { useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { channels as channelNames } from "../../../packages/contracts/planner";
import { channelName } from "../../../packages/contracts/website";
import { Button } from "../../../packages/ui/components/button";
import { inside, keepBusiness, type Business } from "./business";
import { Coming } from "./coming";
import { en as t } from "./en";
import { texts, type Install } from "./install";
import "@fontsource-variable/archivo/wdth.css";
import { Customers } from "./landing/customers";
import css from "./landing/landing.module.css";
import { Included, Prices } from "./landing/offer";
import { Board, Last, Recorded, Rules, Screens } from "./landing/sections";
import { Story } from "./landing/story";
import { Top } from "./landing/top";
import { get } from "./live";
import { Questions, SiteFooter } from "./site";
import { Start } from "./start";
// Promise, try it, why, customers, proof, price, doubts, start. Each part ends
// with the same step: a free week.
export function Landing({ site }: { site: Install }) {
  const t = texts(site),
    home = t.home;
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  const [business, setBusiness] = useState<Business>({ service: "", city: "" });
  const service = business.service.trim(),
    city = business.city.trim(),
    // Where people cannot register by themselves, nothing is filled in.
    kept = (service || city) && !(site.live && site.invite);
  return (
    <QueryClientProvider client={client}>
      <div className={"public " + css.page}>
        <Top site={site} />
        <main id="content" tabIndex={-1}>
          <Story
            site={site}
            title={t.headline}
            intro={t.intro}
            business={business}
            change={(next) => {
              setBusiness(next);
              keepBusiness(next);
            }}
          />
          <div className={css.day} id="record">
            <Recorded />
          </div>
          <Customers site={site} />
          <div className={css.calm}>
            <Screens site={site} />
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
          </div>
          <Rules />
          <div className={css.calm}>
            <Included site={site} />
            <Prices site={site} />
            <section className={css.faq}>
              <h2>{home.faq}</h2>
              <div>
                <Questions items={t.questions} />
                <section className={css.soon} aria-label="Coming soon">
                  <details>
                    <summary>Coming soon</summary>
                    <p>{home.soon}</p>
                    <Coming />
                  </details>
                </section>
              </div>
            </section>
          </div>
          <Last
            title={
              service
                ? home.lastOwn.replace(
                    "{business}",
                    () => inside(service) + (city && " in " + city),
                  )
                : home.last
            }
          >
            <div className={css.actions}>
              <Start site={site} className={css.go!} />
              <span>{kept ? home.kept : home.trial}</span>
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
