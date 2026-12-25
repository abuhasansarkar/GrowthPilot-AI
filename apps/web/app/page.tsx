"use client";
import { useState } from "react";
import * as Select from "@radix-ui/react-select";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  CircleCheck,
  Database,
  Globe2,
  Layers,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Waves,
  Workflow,
  Camera,
  Clock3,
  Languages,
  Monitor,
  LockKeyhole,
} from "lucide-react";
import type { Probe, Workspace } from "../../../packages/contracts";
import { Button } from "../../../packages/ui/components/button";
import { en as t } from "./en";
async function get<T>(key: string): Promise<T> {
  const res = await fetch("/api/" + key);
  if (!res.ok && !(key === "ready" && res.status === 503))
    throw Error("Unavailable");
  return res.json();
}
const names = { harbor: "Harbor Wash", north: "North Studio" };
export default function Page() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Overview />
    </QueryClientProvider>
  );
}
function Overview() {
  const [key, setKey] = useState<keyof typeof names>("harbor");
  const profile = useQuery({
    queryKey: [key],
    queryFn: () => get<Workspace>(key),
  });
  const health = useQuery({
    queryKey: ["ready"],
    queryFn: () => get<Probe>("ready"),
    refetchInterval: 5000,
  });
  const channels = useQuery({
    queryKey: ["destinations"],
    queryFn: () => get<{ name: string; mode: string }[]>("destinations"),
  });
  const p = profile.data,
    h = health.isError ? undefined : health.data;
  const statuses = [!!h, h?.database, h?.redis, h?.worker];
  const values = [p?.service, p?.city, p?.cta, p?.timezone, p?.locale];
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <span className="logo">
              <Navigation size={22} fill="white" />
            </span>
            GrowthPilot
          </div>
          <Select.Root
            value={key}
            onValueChange={(v) => setKey(v as keyof typeof names)}
          >
            <Select.Trigger aria-label="Workspace" className="picker">
              <span>{key === "harbor" ? "HW" : "NS"}</span>
              <Select.Value />
              <ChevronDown size={16} />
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
      </header>
      <main className="wrap">
        <div className="flex items-center justify-between mt-9 mb-5 gap-2">
          <h1>{t.overview}</h1>
          <a
            href="/account"
            className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white"
          >
            Sign in
          </a>
          <span className="badge hidden! sm:inline-flex!">
            <Monitor size={14} />
            {t.demo}
          </span>
        </div>
        <section className={"hero " + key}>
          <div className="eyebrow">
            <Waves size={19} />
            Demo workspace
          </div>
          <h2>{names[key]}</h2>
          <div className="flex items-center gap-2 text-sm">
            <ShieldCheck size={17} />
            {t.disabled}
          </div>
        </section>
        <div className="grid md:grid-cols-[1.12fr_1fr] gap-5 my-5">
          <section className="panel">
            <h2>
              <BriefcaseBusiness />
              {t.profile}
            </h2>
            {profile.isError ? (
              <div role="alert">
                {t.unavailable}{" "}
                <Button onClick={() => profile.refetch()}>{t.retry}</Button>
              </div>
            ) : (
              <dl>
                {[Layers, MapPin, ArrowUpRight, Clock3, Languages].map(
                  (Icon, i) => (
                    <div key={i}>
                      <dt>
                        <Icon />
                        {t.fields[i]}
                      </dt>
                      <dd>
                        {profile.isPending
                          ? "Loading…"
                          : (values[i] ?? t.empty)}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
            )}
          </section>
          <section className="panel">
            <div className="flex justify-between items-center">
              <h2>
                <Activity />
                {t.status}
              </h2>
              <Button
                variant="outline"
                aria-label={t.refresh}
                title={t.refresh}
                className="size-9 p-0"
                disabled={health.isFetching}
                onClick={() => health.refetch()}
              >
                <RefreshCw
                  size={16}
                  className={
                    health.isFetching ? "motion-safe:animate-spin" : ""
                  }
                />
              </Button>
            </div>
            <dl aria-live="polite">
              {[Server, Database, Layers, Workflow].map((Icon, i) => (
                <div key={i}>
                  <dt>
                    <Icon />
                    {t.services[i]}
                  </dt>
                  <dd className={statuses[i] ? "good" : "bad"}>
                    {statuses[i] ? (
                      <CircleCheck size={15} />
                    ) : (
                      <Radio size={15} />
                    )}
                    {health.isPending
                      ? "Checking"
                      : statuses[i]
                        ? "Healthy"
                        : h
                          ? "Degraded"
                          : "Unavailable"}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="note">
              {health.isError
                ? "API unavailable"
                : h?.status === "degraded"
                  ? "Some services are degraded"
                  : "Automatic checks every 5 seconds"}
            </p>
          </section>
        </div>
        <section className="panel">
          <h2>
            <Globe2 />
            {t.channels}
          </h2>
          <div className="grid md:grid-cols-3 gap-3 mt-4">
            {channels.isError ? (
              <Button onClick={() => channels.refetch()}>{t.retry}</Button>
            ) : (
              channels.data?.map(({ name, mode }, i) => (
                <div className="channel" key={name}>
                  <span>
                    {
                      [
                        "W",
                        "f",
                        <Camera key="ig" size={19} />,
                        "in",
                        "G",
                        "@",
                        "P",
                      ][i]
                    }
                  </span>
                  {name}
                  <small>
                    <LockKeyhole size={13} />
                    {mode}
                  </small>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
      <footer className="wrap flex gap-6">
        {Object.entries(t.links).map(([url, label]) => (
          <a key={url} href={"/" + url}>
            {label}
          </a>
        ))}
      </footer>
    </>
  );
}
