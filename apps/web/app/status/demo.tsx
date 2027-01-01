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
import type { Workspace } from "../../../../packages/contracts";
import { Button } from "../../../../packages/ui/components/button";
import { en as t } from "../en";
import { get } from "../live";
const names = { harbor: "Harbor Wash", north: "North Studio" };
// Two fictional businesses from the database, to see that it answers.
export function Demo() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Panel />
    </QueryClientProvider>
  );
}
function Panel() {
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
    </section>
  );
}
