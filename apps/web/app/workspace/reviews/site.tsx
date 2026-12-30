"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  Catalog,
  QueueData,
} from "../../../../../packages/contracts/review";
import { request } from "../../request";
import { ChannelIcon, Pill } from "../ui";
// The workspace's own website. The login is saved once and used for every article.
export function WordPressSite({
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
    [user, name] = useState(""),
    [password, secret] = useState(""),
    [change, edit] = useState(false);
  const healthy = !!c?.catalog;
  const broken = !!c && c.health !== "Healthy" && c.health !== "Disconnected";
  return (
    <section className="card stack" aria-label="WordPress website">
      <h2>
        <ChannelIcon name="WordPress" />
        WordPress
      </h2>
      {!state.ready ? (
        <p>
          This server cannot keep WordPress logins yet. You can review articles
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
                void run(async () => {
                  const found = await request<Catalog>(root + "/connect", {
                    mode: "site",
                    site,
                    user,
                    password,
                  });
                  secret("");
                  edit(false);
                  await done(found);
                });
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
                WordPress username
                <input
                  required
                  maxLength={100}
                  autoComplete="off"
                  value={user}
                  onChange={(e) => name(e.target.value)}
                />
              </label>
              <label>
                Application Password
                <input
                  required
                  type="password"
                  maxLength={200}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => secret(e.target.value)}
                />
              </label>
              <p className="hint">
                Create a user with the Author role in WordPress, then add an
                Application Password in its profile. An administrator login is
                refused. The login is stored encrypted.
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
