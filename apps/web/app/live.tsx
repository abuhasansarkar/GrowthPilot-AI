"use client";
import { useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Activity, CircleCheck, Radio, RefreshCw } from "lucide-react";
import type { Probe } from "../../../packages/contracts";
import { Button } from "../../../packages/ui/components/button";
import { en as t } from "./en";
export async function get<T>(key: string): Promise<T> {
  const res = await fetch("/api/" + key);
  if (!res.ok && !(key === "ready" && res.status === 503))
    throw Error("Unavailable");
  return res.json();
}
export function Health({ plain = false }: { plain?: boolean }) {
  const health = useQuery({
    queryKey: ["ready"],
    queryFn: () => get<Probe>("ready"),
    refetchInterval: 5000,
  });
  const h = health.isError ? undefined : health.data;
  const statuses = [!!h, h?.database, h?.redis, h?.worker];
  return (
    <div className={plain ? "card max-w-2xl" : "inset"}>
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2">
          <Activity size={17} className="text-primary" aria-hidden />
          {t.status}
        </h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.refresh}
          title={t.refresh}
          className="-my-2"
          disabled={health.isFetching}
          onClick={() => health.refetch()}
        >
          <RefreshCw
            className={health.isFetching ? "motion-safe:animate-spin" : ""}
          />
        </Button>
      </div>
      <dl className="facts" aria-live="polite">
        {t.services.map((service, i) => (
          <div key={service}>
            <dt>{service}</dt>
            <dd
              className={
                "flex items-center gap-1.5 " +
                (health.isPending
                  ? ""
                  : statuses[i]
                    ? "text-[#07513f]"
                    : "text-[#8c2911]")
              }
            >
              {statuses[i] ? (
                <CircleCheck size={15} aria-hidden />
              ) : (
                <Radio size={15} aria-hidden />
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
      <p className="hint mt-2">
        {health.isError
          ? "API unavailable"
          : h?.status === "degraded"
            ? "Some services are degraded"
            : "Checked every 5 seconds"}
      </p>
    </div>
  );
}
export function Live() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Health plain />
    </QueryClientProvider>
  );
}
