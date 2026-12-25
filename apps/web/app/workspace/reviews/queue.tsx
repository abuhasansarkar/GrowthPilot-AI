"use client";
import { useState, useEffect } from "react";
import { LinkedIn } from "./linkedin";
import { GoogleBusiness } from "./google";
import { Threads } from "./threads";
import { Pinterest } from "./pinterest";
import {
  boundNetwork,
  demoName,
  networkFor,
  networks,
  type Network,
} from "../../../../../packages/contracts/demo";
import { Instagram } from "./instagram";
import { Facebook } from "./facebook";
import type { SocialState } from "../../../../../packages/contracts/social";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  type Auth,
  type QueueData,
  type Catalog,
  type Review,
  unresolved,
  stale,
  html,
  exportHtml,
} from "../../../../../packages/contracts/review";
import type { Studio } from "../../../../../packages/contracts/studio";
import "../plan/styles.css";
import "./styles.css";
export function ReviewQueue({
  wid,
  campaign,
  start,
}: {
  wid: string;
  campaign?: string;
  start: number;
}) {
  const base = "/v1/workspaces/" + wid,
    root = base + "/reviews";
  const [destination, setDestination] = useState("");
  const [social, setSocial] = useState<SocialState>();
  const [queue, setQueue] = useState<QueueData>(),
    [studio, setStudio] = useState<Studio>(),
    [slot, pick] = useState(start),
    [selected, select] = useState(""),
    [message, notify] = useState(""),
    [busy, wait] = useState(false),
    [reviewer, assign] = useState(""),
    [auth, login] = useState<Auth>({ mode: "demo", user: "", password: "" }),
    [catalog, connect] = useState<Catalog>(),
    [cat, category] = useState(""),
    [tag, label] = useState(""),
    [note, comment] = useState(""),
    [thread, reply] = useState(""),
    [linked, link] = useState(false);
  useEffect(() => {
    let active = true;
    request<QueueData>(root)
      .then((q) => {
        if (active) setQueue(q);
      })
      .catch((e) => notify(e.message));
    if (campaign)
      request<Studio>(base + "/campaigns/" + campaign + "/studio")
        .then((s) => {
          if (active) setStudio(s);
        })
        .catch((e) => notify(e.message));
    return () => {
      active = false;
    };
  }, [root, base, campaign]);
  useEffect(() => {
    if (queue?.role === "owner")
      request<SocialState>("/v1/facebook/" + wid)
        .then(setSocial)
        .catch((e) => notify(e.message));
  }, [queue, wid]);
  const version = studio?.versions[0],
    item = version?.snapshot.items[slot];
  const owner = queue?.role === "owner";
  const article =
    item?.channel === "Facebook" && social?.page
      ? (version?.snapshot.items.findIndex((v) => v.channel === "WordPress") ??
        -1)
      : -1;
  const rows = queue?.rows ?? [];
  const row = rows.find((r) => r.id === selected) ?? rows[0];
  const assigned = row && queue?.membership === row.reviewer;
  function choose(id: string) {
    select(id);
    reply("");
    comment("");
  }
  function disconnect() {
    connect(undefined);
    category("");
    label("");
  }
  async function execute(fn: () => Promise<void>) {
    wait(true);
    notify("");
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function refresh() {
    setQueue(await request<QueueData>(root));
  }
  const network = networkFor(item?.channel);
  const selectedProfile = network && queue?.[network];
  const useDemo =
    selectedProfile?.connected && destination === selectedProfile.handle;
  const problem = useDemo && item && network && networks[network].problem(item);
  const bound = boundNetwork(row?.snapshot);
  const approvedHandle = bound && row?.snapshot[bound];
  const channelLabel = bound && networks[bound].channel;
  const receipt = bound && row?.delivery?.[bound];
  const account = bound && queue?.[bound];
  const runChannel = (key: Network) => (action: string, handle?: string) =>
    void execute(async () => {
      const payload =
        action === "connect" || action === "revoke"
          ? { action, handle, revision: queue?.[key]?.revision }
          : action === "verify"
            ? { action, id: row?.id }
            : {
                action,
                id: row?.id,
                version: row?.version,
                revision: queue?.[key]?.revision,
              };
      const result = await request<{ message: string }>(
        root + "/" + key + (action === "revoke" ? "/revoke" : ""),
        payload,
      );
      if (action === "connect" || action === "revoke") setDestination("");
      await refresh();
      notify(result.message);
    });
  function submit() {
    void execute(async () => {
      const target =
        item?.channel === "WordPress" && catalog
          ? {
              site: catalog.site,
              author: catalog.author,
              category:
                catalog.categories.find((c) => c.id === Number(cat)) ?? null,
              tag: catalog.tags.find((c) => c.id === Number(tag)) ?? null,
            }
          : null;
      const result = await request<{ id: string }>(root + "/submit", {
        campaign,
        slot,
        revision: version?.revision,
        ...(useDemo && network ? { [network]: destination } : {}),
        reviewer: reviewer || undefined,
        facebook:
          item?.channel === "Facebook"
            ? (social?.page ?? undefined)
            : undefined,
        article: linked && article >= 0 ? article : undefined,
        target,
      });
      await refresh();
      choose(result.id);
    });
  }
  function act(r: Review, action: string, parent?: string) {
    void execute(async () => {
      await request(root, {
        id: r.id,
        version: r.version,
        action,
        parent,
        text: action === "comment" ? note : undefined,
        auth: ["draft", "publish"].includes(action) ? auth : undefined,
      });
      await refresh();
      choose(r.id);
    });
  }
  function settle(r: Review, outcome: "release" | "not_sent" | "sent") {
    void execute(async () => {
      await request(root + "/reconcile", {
        id: r.id,
        version: r.version,
        outcome,
      });
      await refresh();
      choose(r.id);
    });
  }
  const open = row ? unresolved(row.history) : [];
  const remote = row?.delivery?.remote;
  const target = row?.snapshot.target;
  const demo = target?.site === "https://wordpress-staging.test";
  return (
    <main className="planner reviews">
      <a href="/workspace">Workspace</a> /{" "}
      <a href={"/workspace/calendar/" + wid}>Calendar</a>
      {queue && queue.role !== "editor" && (
        <>
          {" "}
          / <a href={"/workspace/portal/" + wid}>Client portal</a>
        </>
      )}
      {campaign && (
        <>
          {" "}
          /{" "}
          <a href={"/workspace/studio/" + wid + "/" + campaign}>
            Back to Studio
          </a>
        </>
      )}
      <p className="tag">Review &amp; WordPress</p>
      <h1>Approval queue</h1>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      <fieldset disabled={busy}>
        <div className="tools">
          <Button variant="outline" onClick={() => execute(refresh)}>
            Refresh queue
          </Button>
          <span>
            {rows.filter((r) => r.state === "in_review").length} awaiting review
          </span>
        </div>
        <div className="layout">
          <div>
            {queue?.linkedin && (
              <LinkedIn account={queue.linkedin} run={runChannel("linkedin")} />
            )}
            {queue?.google && (
              <GoogleBusiness
                account={queue.google}
                run={runChannel("google")}
              />
            )}
            {queue?.threads && (
              <Threads account={queue.threads} run={runChannel("threads")} />
            )}
            {queue?.pinterest && (
              <Pinterest
                account={queue.pinterest}
                run={runChannel("pinterest")}
              />
            )}
            {queue?.instagram && (
              <Instagram
                account={queue.instagram}
                run={runChannel("instagram")}
              />
            )}
            {owner && social && (
              <Facebook
                wid={wid}
                campaign={campaign}
                slot={slot}
                value={social}
                run={execute}
                refresh={refresh}
              />
            )}
            {owner && queue && (
              <section className="box">
                <h2>WordPress staging</h2>
                <label>
                  Connection
                  <select
                    value={auth.mode}
                    onChange={(e) => {
                      disconnect();
                      login({
                        mode: e.target.value as Auth["mode"],
                        user: "",
                        password: "",
                      });
                    }}
                  >
                    <option value="demo" disabled={!queue.demo}>
                      Local simulation
                    </option>
                    <option value="staging" disabled={!queue.staging}>
                      Authorized staging
                    </option>
                  </select>
                </label>
                {auth.mode === "staging" ? (
                  <>
                    <p>{queue.staging}</p>
                    <label>
                      Dedicated username
                      <input
                        autoComplete="off"
                        value={auth.user}
                        onChange={(e) => {
                          disconnect();
                          login({ ...auth, user: e.target.value });
                        }}
                      />
                    </label>
                    <label>
                      Application Password
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={auth.password}
                        onChange={(e) => {
                          disconnect();
                          login({ ...auth, password: e.target.value });
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <p>Simulated WordPress. No external requests.</p>
                )}
                <div className="tools">
                  <Button
                    disabled={auth.mode === "demo" && !queue.demo}
                    onClick={() =>
                      execute(async () => {
                        disconnect();
                        connect(
                          await request<Catalog>(root + "/connect", auth),
                        );
                      })
                    }
                  >
                    Check connection
                  </Button>
                  {catalog && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        disconnect();
                        login({ ...auth, user: "", password: "" });
                      }}
                    >
                      Disconnect
                    </Button>
                  )}
                </div>
                {catalog && (
                  <>
                    <p>
                      Author {catalog.author.name} / Publish{" "}
                      {catalog.publish ? "yes" : "no"} / Upload{" "}
                      {catalog.upload ? "yes" : "no"}
                    </p>
                    <label>
                      Category
                      <select
                        value={cat}
                        onChange={(e) => category(e.target.value)}
                      >
                        <option value="">Site default</option>
                        {catalog.categories.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tag
                      <select
                        value={tag}
                        onChange={(e) => label(e.target.value)}
                      >
                        <option value="">None</option>
                        {catalog.tags.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </section>
            )}
            {item && version && (
              <section className="box">
                <h2>Submit version {version.revision}</h2>
                <label>
                  Selected item
                  <select
                    value={slot}
                    onChange={(e) => pick(Number(e.target.value))}
                  >
                    {version.snapshot.items.map((v, i) => (
                      <option key={i} value={i}>
                        {v.channel} / {v.date}
                      </option>
                    ))}
                  </select>
                </label>
                {owner && (
                  <label>
                    Assign reviewer
                    <select
                      value={reviewer}
                      onChange={(e) => assign(e.target.value)}
                    >
                      <option value="">Workspace owner</option>
                      {queue?.reviewers.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.email}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  {item.channel === "WordPress" && catalog
                    ? catalog.site
                    : item.channel === "Facebook" && social?.page
                      ? social.page.name + " / " + social.page.id
                      : owner
                        ? useDemo
                          ? "Local simulation @" + destination
                          : item.channel !== "WordPress"
                            ? "Caption export only"
                            : "HTML export only"
                        : "Goes to the workspace reviewer. A connected Page or earlier destination is kept."}
                </p>
                {owner && article >= 0 && (
                  <label>
                    <input
                      type="checkbox"
                      checked={linked}
                      onChange={(e) => link(e.target.checked)}
                    />{" "}
                    Link to the WordPress article once it is published
                  </label>
                )}
                {selectedProfile?.connected && (
                  <label>
                    {item.channel} destination
                    <select
                      value={useDemo ? destination : ""}
                      onChange={(e) => setDestination(e.target.value)}
                    >
                      <option value="">Export only</option>
                      <option value={selectedProfile.handle!}>
                        Simulate @{selectedProfile.handle}
                      </option>
                    </select>
                  </label>
                )}
                {problem && <p role="alert">{problem}</p>}
                <Button disabled={!!problem} onClick={submit}>
                  Submit selected
                </Button>
              </section>
            )}
            <section className="box">
              <h2>Review history</h2>
              {!rows.length && <p>Submit a saved item from Content Studio.</p>}
              {rows.map((r) => (
                <button
                  key={r.id}
                  className="entry"
                  aria-pressed={r.id === row?.id}
                  onClick={() => choose(r.id)}
                >
                  {r.snapshot.item.channel} / v{r.revision} / {r.state}
                  <br />
                  {r.snapshot.item.title}
                </button>
              ))}
            </section>
          </div>
          {row && (
            <section className="box">
              <p className="tag">
                {row.state} / Version {row.revision} /{" "}
                {row.snapshot.item.channel}
              </p>
              <h2>{row.snapshot.item.title}</h2>
              <p>
                {row.snapshot.item.date} {row.snapshot.time}{" "}
                {row.snapshot.timezone}
              </p>
              <p>
                {target
                  ? target.site +
                    " / " +
                    target.author.name +
                    " / " +
                    (target.category?.name ?? "Default category") +
                    " / " +
                    (target.tag?.name ?? "No tag")
                  : row.snapshot.facebook
                    ? "Facebook / " +
                      row.snapshot.facebook.name +
                      " / " +
                      row.snapshot.facebook.id
                    : (demoName(row.snapshot) ?? "Export only")}
              </p>
              <small>Snapshot {row.hash}</small>
              {row.snapshot.item.graphic && (
                <img
                  src={root + "/" + row.id + "/image"}
                  alt={row.snapshot.item.graphic.alt}
                />
              )}
              <p>
                <strong>Slug</strong> {row.snapshot.item.slug}
              </p>
              {row.snapshot.item.graphic && (
                <p>Image alt text: {row.snapshot.item.graphic.alt}</p>
              )}
              {!row.snapshot.facebook && (
                <>
                  <p>{row.snapshot.item.excerpt}</p>
                  <div
                    className="prose"
                    dangerouslySetInnerHTML={{
                      __html: html(row.snapshot.item),
                    }}
                  />
                </>
              )}
              <a
                download={row.snapshot.item.slug + ".html"}
                href={
                  "data:text/html;charset=utf-8," +
                  encodeURIComponent(exportHtml(row.snapshot.item))
                }
              >
                Export HTML
              </a>
              {row.state === "in_review" && (
                <>
                  <h3>Comments</h3>
                  {row.history
                    .filter((e) => e.action === "comment" && !e.parent)
                    .map((e) => (
                      <article className="week" key={e.id}>
                        <strong>{e.text}</strong>
                        {row.history
                          .filter(
                            (v) => v.action === "comment" && v.parent === e.id,
                          )
                          .map((v) => (
                            <p key={v.id}>{v.text}</p>
                          ))}
                        {open.includes(e) ? (
                          <div className="tools">
                            <Button
                              variant="outline"
                              onClick={() => reply(e.id)}
                            >
                              Reply
                            </Button>
                            <Button onClick={() => act(row, "resolve", e.id)}>
                              Resolve
                            </Button>
                          </div>
                        ) : (
                          " (resolved)"
                        )}
                      </article>
                    ))}
                  <label>
                    {thread ? "Thread reply" : "Review comment"}
                    <textarea
                      maxLength={1200}
                      value={note}
                      onChange={(e) => comment(e.target.value)}
                    />
                  </label>
                  <Button
                    disabled={!note.trim()}
                    onClick={() => act(row, "comment", thread || undefined)}
                  >
                    Add comment
                  </Button>
                  {assigned && (
                    <div className="tools">
                      <Button
                        disabled={!!open.length}
                        onClick={() => act(row, "approve")}
                      >
                        Approve selected
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => act(row, "changes_requested")}
                      >
                        Request changes
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => act(row, "reject")}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </>
              )}
              {row.snapshot.item.channel !== "WordPress" && (
                <a
                  className="block mt-3"
                  download={row.snapshot.item.slug + ".txt"}
                  href={
                    "data:text/plain;charset=utf-8," +
                    encodeURIComponent(
                      (row.snapshot.item.channel === "Pinterest"
                        ? row.snapshot.item.title + "\n\n"
                        : "") +
                        row.snapshot.item.blocks.content
                          .map((p) => p.content[0]?.text)
                          .join("\n\n") +
                        "\n\n" +
                        row.snapshot.item.cta,
                    )
                  }
                >
                  Export caption
                </a>
              )}
              {bound && approvedHandle && (
                <div className="week">
                  <h3>
                    {channelLabel} demo @{approvedHandle}
                  </h3>
                  {bound === "google" && (
                    <p>
                      Learn more button opens{" "}
                      <code className="break-all">{row.snapshot.item.cta}</code>
                    </p>
                  )}
                  {bound === "pinterest" && (
                    <p>
                      Pin opens{" "}
                      <code className="break-all">{row.snapshot.item.cta}</code>
                    </p>
                  )}
                  {receipt && <p>Simulated receipt {receipt.media}</p>}
                  {account &&
                    (!account.connected || account.handle !== approvedHandle ? (
                      <p>Reconnect the approved demo account.</p>
                    ) : receipt ? (
                      <Button onClick={() => runChannel(bound)("verify")}>
                        Verify {channelLabel} receipt
                      </Button>
                    ) : (
                      row.state === "approved" && (
                        <Button onClick={() => runChannel(bound)("publish")}>
                          Simulate {channelLabel} post
                        </Button>
                      )
                    ))}
                </div>
              )}
              {row.snapshot.facebook && (
                <>
                  <div className="week">
                    <strong>
                      {row.snapshot.facebook.simulated
                        ? "Simulated Facebook"
                        : "Facebook test Page"}{" "}
                      /{" "}
                      {row.snapshot.item.graphic
                        ? "Single photo"
                        : "Text and link"}
                    </strong>
                    <p style={{ whiteSpace: "pre-wrap" }}>
                      {row.snapshot.item.blocks.content
                        .map((p) => p.content[0]?.text)
                        .join("\n\n")}
                    </p>
                    <p>
                      {row.snapshot.article
                        ? "Links to the published address of: " +
                          row.snapshot.article.title
                        : row.snapshot.item.cta}
                    </p>
                  </div>
                  {owner &&
                    row.state === "approved" &&
                    (!row.delivery || row.delivery.status === "paused") &&
                    (row.snapshot.facebook.simulated || social?.enabled) &&
                    (social?.page?.id === row.snapshot.facebook.id &&
                    social.page.simulated ===
                      row.snapshot.facebook.simulated ? (
                      <Button
                        onClick={() =>
                          execute(async () => {
                            await request(root + "/facebook", {
                              id: row.id,
                              version: row.version,
                              page: social.page?.id,
                            });
                            await refresh();
                          })
                        }
                      >
                        {social.page.simulated
                          ? "Simulate Facebook send"
                          : "Send once to test Page"}
                      </Button>
                    ) : (
                      <p>Wrong account. Reconnect the approved Page.</p>
                    ))}
                  {row.delivery?.receipt && (
                    <article className="week">
                      <h3>
                        {row.delivery.receipt.simulated
                          ? "Simulated receipt"
                          : "Facebook receipt"}
                      </h3>
                      <p>
                        {row.delivery.receipt.remoteId} /{" "}
                        {row.delivery.receipt.kind} / {row.delivery.receipt.at}
                      </p>
                      {row.delivery.receipt.permalink && (
                        <a
                          href={row.delivery.receipt.permalink}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Verify on Facebook
                        </a>
                      )}
                      <a
                        download="facebook-receipt.json"
                        href={
                          "data:application/json;charset=utf-8," +
                          encodeURIComponent(
                            JSON.stringify(row.delivery.receipt, null, 2),
                          )
                        }
                      >
                        Export receipt
                      </a>
                    </article>
                  )}
                </>
              )}
              {row.delivery && !row.snapshot.facebook && !approvedHandle && (
                <p role="status">
                  {demo ? "Simulation" : "Staging"} / {row.delivery.status}{" "}
                  {row.delivery.reason}
                </p>
              )}
              {row.snapshot.facebook && row.delivery?.reason && (
                <p role="alert">{row.delivery.reason}</p>
              )}
              {row.delivery?.status === "sending" && (
                <div className="week">
                  <p role="status">
                    Delivery in progress. Refresh the queue in a few minutes.
                  </p>
                  {owner && stale(row.delivery, row.updated_at) && (
                    <>
                      <p>
                        This delivery stopped responding. Releasing it never
                        resends.
                      </p>
                      <Button onClick={() => settle(row, "release")}>
                        Release stuck delivery
                      </Button>
                    </>
                  )}
                </div>
              )}
              {owner &&
                row.snapshot.facebook &&
                row.delivery?.status === "uncertain" && (
                  <div className="week">
                    <p>
                      Open {row.snapshot.facebook.name} on Facebook and look for
                      this post, including recent activity. Then record what you
                      found.
                    </p>
                    <div className="tools">
                      <Button
                        variant="outline"
                        onClick={() => settle(row, "not_sent")}
                      >
                        Not on the Page
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => settle(row, "sent")}
                      >
                        Found on the Page
                      </Button>
                    </div>
                  </div>
                )}
              {remote && (
                <p>
                  Post #{remote.id} / Revision{" "}
                  {remote.revisionId ?? remote.revision} / Media #{remote.media}
                  <br />
                  {demo ? (
                    <span>{remote.link} (simulated)</span>
                  ) : (
                    <a
                      href={
                        target?.site +
                        "/wp-admin/post.php?post=" +
                        remote.id +
                        "&action=edit"
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open staging post
                    </a>
                  )}
                  {!demo && row.delivery?.status === "published" && (
                    <a href={remote.link}>View permalink</a>
                  )}
                </p>
              )}
              {row.state === "approved" &&
                !["published", "sending"].includes(
                  row.delivery?.status ?? "",
                ) && (
                  <div className="tools">
                    {(assigned || owner) && (
                      <Button
                        variant="outline"
                        onClick={() => act(row, "revoke")}
                      >
                        Revoke approval
                      </Button>
                    )}
                    {owner &&
                      target &&
                      (!row.delivery ||
                        ["draft", "paused"].includes(row.delivery.status)) &&
                      (catalog?.site === target.site ? (
                        <Button
                          onClick={() => act(row, remote ? "publish" : "draft")}
                        >
                          {demo ? "Simulate " : ""}
                          {remote
                            ? "Publish on staging"
                            : "Create staging draft"}
                        </Button>
                      ) : (
                        <p>Check the reviewed connection before delivery.</p>
                      ))}
                  </div>
                )}
              {demo && remote && (
                <details>
                  <summary>Open simulated staging post</summary>
                  <article>
                    <h3>{row.snapshot.item.title}</h3>
                    {row.snapshot.item.graphic && (
                      <img
                        src={root + "/" + row.id + "/image"}
                        alt={row.snapshot.item.graphic.alt}
                      />
                    )}
                    <div
                      className="prose"
                      dangerouslySetInnerHTML={{
                        __html: html(row.snapshot.item),
                      }}
                    />
                  </article>
                </details>
              )}
              <details>
                <summary>Activity history</summary>
                {row.history.map((e) => (
                  <p key={e.id}>
                    {new Date(e.at).toLocaleString()} / {e.action} / {e.actor}{" "}
                    {e.text}
                  </p>
                ))}
              </details>
            </section>
          )}
        </div>
      </fieldset>
    </main>
  );
}
