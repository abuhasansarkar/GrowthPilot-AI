"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  Catalog,
  QueueData,
} from "../../../../../packages/contracts/review";
import {
  platformIds,
  platforms,
  type Platform,
} from "../../../../../packages/contracts/website";
import { request } from "../../request";
import { ChannelIcon, Pill } from "../ui";
// The workspace's own website. The login is saved once and used for every article.
export function WebsiteCard({
  root,
  brand,
  state,
  run,
  done,
  children,
}: {
  root: string;
  brand: string;
  state: NonNullable<QueueData["wordpress"]>;
  run: (fn: () => Promise<void>) => Promise<void>;
  done: (catalog?: Catalog) => Promise<void>;
  children: ReactNode;
}) {
  const { connection: c, sites } = state;
  const [site, choose] = useState(c?.site ?? sites[0] ?? ""),
    [platform, use] = useState<Platform>(c?.platform ?? "wordpress"),
    [login, fill] = useState<Record<string, string>>({}),
    [change, edit] = useState(false);
  const about = platforms[platform];
  const healthy = !!c?.catalog;
  const broken = !!c && c.health !== "Healthy" && c.health !== "Disconnected";
  const connect = () =>
    run(async () => {
      const found = await request<Catalog>(
        root + (platform === "wordpress" ? "/connect" : "/website/connect"),
        platform === "wordpress"
          ? { mode: "site", site, ...login }
          : { platform, site, login },
      );
      fill({});
      edit(false);
      await done(found);
    });
  return (
    <section className="card stack" aria-label="Website">
      <h2>
        <ChannelIcon name={c ? platforms[c.platform].name : "Website"} />
        Website
        {c && <Pill>{platforms[c.platform].name}</Pill>}
      </h2>
      {!state.ready ? (
        <p>
          This server cannot keep website logins yet. You can review articles
          and export HTML.
        </p>
      ) : !sites.length ? (
        <p>
          <Link className="link" href={brand}>
            Verify your website in Brand Hub
          </Link>{" "}
          first. Then you can connect it here.
        </p>
      ) : (
        <>
          {c && (
            <div className="row between">
              <strong className="text-sm break-all">
                {c.site.replace("https://", "")}
              </strong>
              <Pill tone={healthy ? "good" : broken ? "warn" : "plain"}>
                {healthy ? "Connected" : broken ? "Reconnect" : "Disconnected"}
              </Pill>
            </div>
          )}
          {broken && (
            <p role="alert" className="banner warn">
              {platforms[c.platform].name} refused the saved login. Connect
              again to continue.
            </p>
          )}
          {healthy && !change ? (
            <>
              {children}
              <div className="row">
                <Button variant="outline" onClick={() => edit(true)}>
                  Change login
                </Button>
                <Button
                  variant="danger"
                  onClick={() =>
                    run(async () => {
                      await request(root + "/wordpress/disconnect", {});
                      await done();
                    })
                  }
                >
                  Disconnect
                </Button>
              </div>
            </>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void connect();
              }}
            >
              {sites.length > 1 && (
                <label>
                  Website
                  <select value={site} onChange={(e) => choose(e.target.value)}>
                    {sites.map((s) => (
                      <option key={s} value={s}>
                        {s.replace("https://", "")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Built with
                <select
                  value={platform}
                  onChange={(e) => {
                    use(platformIds.find((p) => p === e.target.value)!);
                    fill({});
                  }}
                >
                  {platformIds.map((p) => (
                    <option key={p} value={p}>
                      {platforms[p].name}
                    </option>
                  ))}
                </select>
              </label>
              {about.fields.map((f) => (
                <label key={platform + f.name}>
                  {f.label}
                  <input
                    required
                    type={f.secret ? "password" : "text"}
                    maxLength={4000}
                    autoComplete={f.secret ? "new-password" : "off"}
                    value={login[f.name] ?? ""}
                    onChange={(e) =>
                      fill({ ...login, [f.name]: e.target.value })
                    }
                  />
                </label>
              ))}
              <p className="hint">
                {about.help} The login is stored encrypted.
              </p>
              <div className="row">
                <Button>
                  Connect {site.replace("https://", "") || "website"}
                </Button>
                {change && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => edit(false)}
                  >
                    Keep current login
                  </Button>
                )}
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
