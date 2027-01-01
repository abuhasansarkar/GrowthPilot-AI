"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ListChecks,
  Plug,
  RefreshCw,
  Send,
} from "lucide-react";
import {
  boundNetwork,
  demoName,
  networkFor,
  networkIds,
  networks,
  type Network,
} from "../../../../../packages/contracts/demo";
import { Facebook } from "./facebook";
import { Simulator } from "./simulator";
import {
  ChannelIcon,
  Empty,
  Loading,
  PageHead,
  zone,
  Pill,
  progress,
  reveal,
  stateName,
} from "../ui";
import { useWhen } from "../shell";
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
import { deliveryGuidance } from "../../../../../packages/contracts/preflight";
import type { Studio } from "../../../../../packages/contracts/studio";
import {
  channelName,
  platformName,
  platforms,
} from "../../../../../packages/contracts/website";
import { postStates } from "../../../../../packages/contracts/channels";
import { Coming } from "../../coming";
import { LiveChannel } from "./live";
import { WebsiteCard } from "./site";
export function ReviewQueue({
  wid,
  campaign,
  start,
  first = {},
}: {
  wid: string;
  campaign?: string;
  start: number;
  first?: { item?: string; status?: string; channel?: string; view?: string };
}) {
  const base = "/v1/workspaces/" + wid,
    root = base + "/reviews";
  const when = useWhen();
  const [destination, setDestination] = useState("");
  const [social, setSocial] = useState<SocialState>();
  const [queue, setQueue] = useState<QueueData>(),
    [studio, setStudio] = useState<Studio>(),
    [slot, pick] = useState(start),
    [selected, select] = useState(first.item ?? ""),
    [banner, setNote] = useState({ text: "", good: false }),
    [view, setView] = useState<"queue" | "channels">(
      first.view === "channels" ? "channels" : "queue",
    ),
    [query, search] = useState(""),
    [filter, setFilter] = useState(first.status ?? ""),
    [channel, setChannel] = useState(first.channel ?? ""),
    [sort, setSort] = useState("recent"),
    [restored, restore] = useState(false),
    [limit, extend] = useState(20),
    [busy, wait] = useState(false),
    [reviewer, assign] = useState(""),
    [auth, login] = useState<Auth>({ mode: "demo", user: "", password: "" }),
    [catalog, connect] = useState<Catalog>(),
    [cat, category] = useState(""),
    [tag, label] = useState(""),
    [writer, sign] = useState(""),
    [live, bind] = useState(true),
    [note, comment] = useState(""),
    [thread, reply] = useState(""),
    [linked, link] = useState(false);
  const message = banner.text,
    notify = (text: string, good = false) => setNote({ text, good });
  const store = "reviews:" + wid;
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(store) ?? "{}");
      if (saved.sort === "planned") setSort("planned");
      // A link that names a post or a filter wins over the saved choice.
      if (!first.item && !first.status && !first.channel && !campaign) {
        if (typeof saved.status === "string") setFilter(saved.status);
        if (typeof saved.channel === "string") setChannel(saved.channel);
      }
    } catch {
      /* Ignore an unreadable preference. */
    }
    restore(true);
    // The route remounts this screen when its address changes.
  }, [store]);
  useEffect(() => {
    if (restored)
      localStorage.setItem(
        store,
        JSON.stringify({ status: filter, channel, sort }),
      );
  }, [restored, store, filter, channel, sort]);
  useEffect(() => {
    let active = true;
    request<QueueData>(root)
      .then((q) => {
        if (!active) return;
        setQueue(q);
        if (!q.demo && q.staging) login((v) => ({ ...v, mode: "staging" }));
        else if (q.wordpress?.ready) {
          login((v) => ({ ...v, mode: "site" }));
          connect(q.wordpress.connection?.catalog ?? undefined);
        }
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
        .then((next) => {
          setSocial(next);
          // Facebook returns here to pick a Page.
          if (!campaign && next?.options.length) setView("channels");
        })
        .catch((e) => notify(e.message));
  }, [queue, wid, campaign]);
  const version = studio?.versions[0],
    item = version?.snapshot.items[slot];
  const owner = queue?.role === "owner";
  const network = networkFor(item?.channel);
  // The connected live account that fits the selected item.
  const wired = network && queue?.channels?.[network];
  const liveAccount =
    network && wired?.ready && wired.health === "Healthy" && wired.account
      ? { network, ...wired.account }
      : undefined;
  const article =
    (item?.channel === "Facebook" && social?.page) || (liveAccount && live)
      ? (version?.snapshot.items.findIndex((v) => v.channel === "WordPress") ??
        -1)
      : -1;
  const rows = queue?.rows ?? [];
  const words = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!filter || progress(r) === filter) &&
      (!channel || r.snapshot.item.channel === channel) &&
      (!words ||
        (r.snapshot.item.title + " " + channelName(r.snapshot.item.channel))
          .toLowerCase()
          .includes(words)),
  );
  if (sort === "planned")
    shown.sort((a, b) =>
      a.snapshot.item.date.localeCompare(b.snapshot.item.date),
    );
  // Without a choice, open the first listed item that this person can decide.
  const row =
    rows.find((r) => r.id === selected) ??
    shown.find(
      (r) => r.state === "in_review" && r.reviewer === queue?.membership,
    ) ??
    shown[0] ??
    rows[0];
  const waitingFor = queue?.reviewers.find(
    (r) => r.id === row?.reviewer,
  )?.email;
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
    sign("");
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
  const selectedProfile = network && queue?.[network];
  const useDemo =
    selectedProfile?.connected && destination === selectedProfile.handle;
  const problem =
    (useDemo || (liveAccount && live)) &&
    item &&
    network &&
    networks[network].problem(item);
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
      notify(result.message, true);
    });
  function submit() {
    void execute(async () => {
      const target =
        item?.channel === "WordPress" && catalog
          ? {
              ...(catalog.platform ? { platform: catalog.platform } : {}),
              site: catalog.site,
              author:
                catalog.authors?.find((a) => String(a.id) === writer) ??
                catalog.author,
              category:
                catalog.categories.find((c) => String(c.id) === cat) ??
                (about.required ? catalog.categories[0] : null) ??
                null,
              tag: catalog.tags.find((c) => String(c.id) === tag) ?? null,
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
        channel: live && !problem ? liveAccount : undefined,
        article: linked && article >= 0 ? article : undefined,
        target,
      });
      await refresh();
      choose(result.id);
    });
  }
  const typed = !!note.trim();
  // A typed comment goes out with a request or a rejection.
  function act(r: Review, action: string, parent?: string) {
    const talks = ["comment", "changes_requested", "reject"].includes(action);
    void execute(async () => {
      await request(root, {
        id: r.id,
        version: r.version,
        action,
        parent: talks ? (typed && thread) || undefined : parent,
        text: talks && typed ? note : undefined,
        auth: ["draft", "publish"].includes(action) ? auth : undefined,
      });
      await refresh();
      if (action !== "resolve") return choose(r.id);
      select(r.id);
      if (parent === thread) reply("");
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
  const own = auth.mode === "site" ? queue?.wordpress : undefined;
  const about = platforms[catalog?.platform ?? "wordpress"];
  const placement = catalog && (
    <>
      <p>
        Author {catalog.author.name}.{" "}
        {catalog.publish ? "Can publish" : "Cannot publish"} and{" "}
        {catalog.upload ? "can upload images" : "cannot upload images"}.
      </p>
      <div className="fields">
        {!!catalog.authors && catalog.authors.length > 1 && (
          <label>
            Author
            <select value={writer} onChange={(e) => sign(e.target.value)}>
              {catalog.authors.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {about.place && (
          <label>
            {about.place}
            <select value={cat} onChange={(e) => category(e.target.value)}>
              {!about.required && <option value="">Site default</option>}
              {catalog.categories.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {about.tag && (
          <label>
            {about.tag}
            <select value={tag} onChange={(e) => label(e.target.value)}>
              <option value="">None</option>
              {catalog.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </>
  );
  const post = row?.snapshot.item;
  const caption = post?.blocks.content
    .map((p) => p.content[0]?.text)
    .join("\n\n");
  const place = !row
    ? ""
    : target
      ? target.site.replace("https://", "")
      : row.snapshot.facebook
        ? row.snapshot.facebook.name
        : (row.snapshot.channel?.name ??
          demoName(row.snapshot) ??
          "Export only");
  // A saved filter can name a status that no row has now.
  const options = (values: string[], now: string) =>
    [...new Set(now ? [...values, now] : values)].sort();
  function reset() {
    search("");
    setFilter("");
    setChannel("");
    extend(20);
  }
  const simulator = (key: Network) => {
    const state = queue?.[key];
    return state ? (
      <Simulator
        key={key}
        network={key}
        account={state}
        run={runChannel(key)}
      />
    ) : null;
  };
  const connection = (key: Network) => {
    const state = queue?.channels?.[key];
    return state ? (
      <LiveChannel
        key={key}
        wid={wid}
        network={key}
        state={state}
        campaign={campaign}
        slot={slot}
        run={execute}
        refresh={async () => {
          await refresh();
        }}
      />
    ) : (
      simulator(key)
    );
  };
  const facebook = owner && social && (
    <Facebook
      wid={wid}
      campaign={campaign}
      slot={slot}
      value={social}
      run={execute}
      refresh={refresh}
    />
  );
  const website = owner && queue && own && (
    <WebsiteCard
      root={root}
      brand={"/workspace/brand/" + wid}
      state={own}
      run={execute}
      done={async (next) => {
        disconnect();
        connect(next);
        await refresh();
      }}
    >
      {placement}
    </WebsiteCard>
  );
  const staging = owner && queue && !own && (
    <section className="card stack">
      <h2>
        <ChannelIcon name="WordPress" />
        WordPress staging
      </h2>
      {!queue.demo && !queue.staging ? (
        <p>
          WordPress staging is not configured for this workspace. You can still
          review articles and export HTML.
        </p>
      ) : (
        <>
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
          <div className="row">
            <Button
              variant={catalog ? "outline" : "default"}
              disabled={auth.mode === "demo" && !queue.demo}
              onClick={() =>
                execute(async () => {
                  disconnect();
                  connect(await request<Catalog>(root + "/connect", auth));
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
          {placement}
        </>
      )}
    </section>
  );
  // The connection for one channel sits next to the item that needs it.
  const panel = (channel?: string) => {
    if (channel === "WordPress") return website || staging;
    if (channel === "Facebook") return facebook;
    const key = networkFor(channel);
    return key ? connection(key) : null;
  };
  const connected =
    networkIds.filter(
      (n) =>
        queue?.[n]?.connected ||
        (queue?.channels?.[n].account &&
          queue.channels[n].health === "Healthy"),
    ).length +
    (social?.page ? 1 : 0) +
    (catalog ? 1 : 0);
  const fb = row?.snapshot.facebook;
  const net = row?.snapshot.channel;
  const netState = net && queue?.channels?.[net.network];
  const netReady =
    !!netState &&
    netState.health === "Healthy" &&
    netState.account?.id === net.id;
  const site = platformName(target?.platform);
  const check =
    row && owner
      ? deliveryGuidance({
          status: row.delivery?.status,
          overdue: stale(row.delivery, row.updated_at),
          approved: row.state === "approved",
          // Nobody can resolve a comment on a closed item.
          unresolved: ["in_review", "approved"].includes(row.state)
            ? open.length
            : 0,
          bound: !!(target || bound || fb || net),
          simulated: !!(demo || bound || fb?.simulated),
          connected: target
            ? target.site === catalog?.site
            : net
              ? netReady
              : fb
                ? fb.id === social?.page?.id &&
                  fb.simulated === social.page.simulated
                : !!(
                    account &&
                    account.connected &&
                    account.handle === approvedHandle
                  ),
          enabled: target
            ? own
              ? own.live
              : demo
                ? !!queue?.demo
                : !!queue?.staging
            : net
              ? !!netState?.enabled
              : fb
                ? !!(fb.simulated || social?.enabled)
                : !!bound,
          draftOnly: !!(target && !own && !demo && !queue?.stagingPublish),
        })
      : null;
  const needsPanel =
    row?.state === "approved" &&
    row.snapshot.item.channel !== item?.channel &&
    !["published", "sending"].includes(row.delivery?.status ?? "") &&
    ((bound && (!account?.connected || account.handle !== approvedHandle)) ||
      (target && catalog?.site !== target.site) ||
      (net && !netReady) ||
      (row.snapshot.facebook && social?.page?.id !== row.snapshot.facebook.id));
  return (
    <main className="page">
      <PageHead
        title="Approval queue"
        actions={
          <>
            {campaign && (
              <Link
                className="btn-link"
                href={"/workspace/studio/" + wid + "/" + campaign}
              >
                <ArrowLeft size={16} aria-hidden />
                Back to Studio
              </Link>
            )}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => execute(refresh)}
            >
              <RefreshCw aria-hidden />
              Refresh queue
            </Button>
          </>
        }
      >
        Read the exact version that will be sent, then approve it or ask for
        changes.
      </PageHead>
      {message && (
        <p
          role={banner.good ? "status" : "alert"}
          className={"banner pinned" + (banner.good ? "" : " bad")}
        >
          {message}
        </p>
      )}
      {!queue ? (
        !message && <Loading rows={2} />
      ) : (
        <fieldset disabled={busy}>
          {owner && (
            <div className="segments mb-4">
              <button
                aria-pressed={view === "queue"}
                onClick={() => setView("queue")}
              >
                <ListChecks aria-hidden />
                Review queue
              </button>
              <button
                aria-pressed={view === "channels"}
                onClick={() => setView("channels")}
              >
                <Plug aria-hidden />
                Channels
              </button>
            </div>
          )}
          {view === "channels" ? (
            <>
              <p className="lead mb-4">
                {connected
                  ? connected + " connected. "
                  : "Nothing is connected yet. "}
                Connect a channel here once. Each approved post keeps the
                account it was approved for.
              </p>
              <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {website || staging}
                {facebook}
                {networkIds.map(connection)}
              </div>
              <section className="stack mt-8" aria-label="Coming soon">
                <h2>Coming soon</h2>
                <p>
                  These are planned. They are not part of a plan or a price yet.
                </p>
                <Coming />
              </section>
            </>
          ) : (
            <>
              {item && version && (
                <div
                  className={
                    "mb-5 cols" + (panel(item.channel) ? " halves" : "")
                  }
                >
                  <section className="card stack">
                    <h2>
                      <Send aria-hidden />
                      Submit version {version.revision}
                    </h2>
                    <label>
                      Selected item
                      <select
                        value={slot}
                        onChange={(e) => pick(Number(e.target.value))}
                      >
                        {version.snapshot.items.map((v, i) => (
                          <option key={i} value={i}>
                            {channelName(v.channel)}, {when(v.date)}: {v.title}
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
                          {queue.reviewers.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.email}
                            </option>
                          ))}
                        </select>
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
                    {liveAccount && (
                      <label>
                        {item.channel} destination
                        <select
                          value={live ? "live" : ""}
                          onChange={(e) => bind(!!e.target.value)}
                        >
                          <option value="live">{liveAccount.name}</option>
                          <option value="">Export only</option>
                        </select>
                      </label>
                    )}
                    {owner && article >= 0 && (
                      <label>
                        <input
                          type="checkbox"
                          checked={linked}
                          onChange={(e) => link(e.target.checked)}
                        />
                        Link to the website article once it is published
                      </label>
                    )}
                    {problem && (
                      <p role="alert" className="banner warn">
                        {problem}
                      </p>
                    )}
                    <div className="row">
                      <Button disabled={!!problem} onClick={submit}>
                        Submit selected
                      </Button>
                      <span className="hint">
                        {item.channel === "WordPress" && catalog
                          ? "Goes to " + catalog.site.replace("https://", "")
                          : item.channel === "Facebook" && social?.page
                            ? "Goes to " + social.page.name
                            : liveAccount && live
                              ? "Goes to " + liveAccount.name
                              : owner
                                ? useDemo
                                  ? "Local simulation @" + destination
                                  : item.channel !== "WordPress"
                                    ? "Caption export only"
                                    : "HTML export only"
                                : "Goes to the workspace reviewer. A connected Page or earlier destination is kept."}
                      </span>
                    </div>
                  </section>
                  {panel(item.channel)}
                </div>
              )}
              {!row ? (
                <Empty title="Nothing to review yet">
                  <p>
                    Submit a saved item from Content Studio. It will wait here
                    until the reviewer decides.
                  </p>
                  {!campaign && queue.role !== "reviewer" && (
                    <Link
                      className="btn-link primary"
                      href={"/workspace/studio/" + wid}
                    >
                      Go to Content Studio
                    </Link>
                  )}
                </Empty>
              ) : (
                <div className="cols aside-main">
                  <section className="card stack sticky" aria-label="Reviews">
                    <div className="row between">
                      <h2>Reviews</h2>
                      <span className="meta">
                        {rows.filter((r) => r.state === "in_review").length}{" "}
                        awaiting review
                      </span>
                    </div>
                    {(rows.length > 1 || filter || channel) && (
                      <div className="filters">
                        <input
                          type="search"
                          aria-label="Search reviews"
                          placeholder="Search by title"
                          value={query}
                          onChange={(e) => search(e.target.value)}
                        />
                        <select
                          aria-label="Filter by status"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          <option value="">All statuses</option>
                          {options(rows.map(progress), filter).map((s) => (
                            <option key={s} value={s}>
                              {stateName(s)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Filter by channel"
                          value={channel}
                          onChange={(e) => setChannel(e.target.value)}
                        >
                          <option value="">All channels</option>
                          {options(
                            rows.map((r) => r.snapshot.item.channel),
                            channel,
                          ).map((c) => (
                            <option key={c} value={c}>
                              {channelName(c)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Sort reviews"
                          value={sort}
                          onChange={(e) => setSort(e.target.value)}
                        >
                          <option value="recent">Newest first</option>
                          <option value="planned">Planned date</option>
                        </select>
                        {(filter || channel || words) && (
                          <button className="link text-sm" onClick={reset}>
                            Reset filters
                          </button>
                        )}
                      </div>
                    )}
                    <div className="-mx-2">
                      {shown.slice(0, limit).map((r) => (
                        <button
                          key={r.id}
                          className="item"
                          aria-pressed={r.id === row.id}
                          onClick={() => {
                            choose(r.id);
                            reveal();
                          }}
                        >
                          <ChannelIcon name={r.snapshot.item.channel} />
                          <span>
                            <b>{r.snapshot.item.title}</b>{" "}
                            <small className="mb-1">
                              {channelName(r.snapshot.item.channel)}, version{" "}
                              {r.revision}
                            </small>{" "}
                            <Pill state={progress(r)} />
                          </span>
                        </button>
                      ))}
                      {!shown.length && (
                        <p className="p-3">No post matches these filters.</p>
                      )}
                      {shown.length > limit && (
                        <Button
                          variant="ghost"
                          className="w-full"
                          onClick={() => extend(limit + 20)}
                        >
                          Show {Math.min(20, shown.length - limit)} more
                        </Button>
                      )}
                    </div>
                  </section>
                  <div id="detail" className="stack">
                    <section className="card stack">
                      <div className="row between">
                        <span className="flex items-center gap-2.5 text-sm font-semibold">
                          <ChannelIcon name={row.snapshot.item.channel} />
                          {channelName(row.snapshot.item.channel)}
                        </span>
                        <Pill state={progress(row)} />
                      </div>
                      <h2 className="text-xl!">{row.snapshot.item.title}</h2>
                      <dl className="facts">
                        <div>
                          <dt>Planned for</dt>
                          <dd>
                            {when(
                              row.snapshot.item.date + "T" + row.snapshot.time,
                            )}{" "}
                            <span className="font-normal">
                              {zone(row.snapshot.timezone)}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt>Goes to</dt>
                          <dd>{place}</dd>
                        </div>
                        <div>
                          <dt>Draft version</dt>
                          <dd>{row.revision}</dd>
                        </div>
                      </dl>
                      {check && (
                        <section
                          aria-label="Delivery check"
                          className="inset stack tight"
                        >
                          <div className="row between">
                            <h3>Delivery check</h3>
                            <Pill>{check.route}</Pill>
                          </div>
                          {(row.delivery?.status !== "sending" ||
                            stale(row.delivery, row.updated_at)) && (
                            <p>{check.step}</p>
                          )}
                        </section>
                      )}
                      {bound && approvedHandle && (
                        <div className="inset stack tight">
                          <h3>
                            {channelLabel} demo @{approvedHandle}
                          </h3>
                          {receipt && <p>Simulated receipt {receipt.media}</p>}
                          {account &&
                            (!account.connected ||
                            account.handle !== approvedHandle ? (
                              <p>Reconnect the approved demo account.</p>
                            ) : receipt ? (
                              <Button
                                className="justify-self-start"
                                onClick={() => runChannel(bound)("verify")}
                              >
                                Verify {channelLabel} receipt
                              </Button>
                            ) : (
                              row.state === "approved" && (
                                <Button
                                  className="justify-self-start"
                                  onClick={() => runChannel(bound)("publish")}
                                >
                                  Simulate {channelLabel} post
                                </Button>
                              )
                            ))}
                          {row.state === "in_review" && (
                            <p>You can simulate the post after approval.</p>
                          )}
                        </div>
                      )}
                      {net &&
                        owner &&
                        row.state === "approved" &&
                        (!row.delivery || row.delivery.status === "paused") &&
                        (netReady ? (
                          <p>
                            Choose its time in the{" "}
                            <Link
                              className="link"
                              href={"/workspace/calendar/" + wid}
                            >
                              calendar
                            </Link>
                            . It goes out by itself.
                          </p>
                        ) : (
                          <p className="banner warn">
                            Reconnect {net.name} before you schedule this post.
                          </p>
                        ))}
                      {(row.snapshot.facebook || net) && (
                        <>
                          {row.snapshot.facebook &&
                            owner &&
                            row.state === "approved" &&
                            (!row.delivery ||
                              row.delivery.status === "paused") &&
                            (row.snapshot.facebook.simulated ||
                              social?.enabled) &&
                            (social?.page?.id === row.snapshot.facebook.id &&
                            social.page.simulated ===
                              row.snapshot.facebook.simulated ? (
                              <Button
                                className="justify-self-start"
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
                              <p className="banner warn">
                                Wrong account. Reconnect the approved Page.
                              </p>
                            ))}
                          {row.delivery?.receipt && (
                            <div className="inset stack tight">
                              <h3>
                                {row.delivery.receipt.simulated
                                  ? "Simulated receipt"
                                  : channelName(row.snapshot.item.channel) +
                                    " receipt"}
                              </h3>
                              {row.delivery.receipt.state &&
                                row.delivery.receipt.state !== "live" && (
                                  <p className="banner warn">
                                    {postStates[row.delivery.receipt.state]}
                                  </p>
                                )}
                              <p>
                                {row.delivery.receipt.kind === "photo"
                                  ? "Photo"
                                  : "Link"}{" "}
                                post, {when(row.delivery.receipt.at)}. ID{" "}
                                {row.delivery.receipt.remoteId}
                              </p>
                              {row.delivery.receipt.checkedAt && (
                                <p role="status">
                                  {row.delivery.receipt.simulated
                                    ? "Simulation checked"
                                    : "Post ID verified"}{" "}
                                  · {when(row.delivery.receipt.checkedAt)}
                                </p>
                              )}
                              <div className="row gap-4!">
                                {owner && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      execute(async () => {
                                        await request(
                                          root +
                                            (net
                                              ? "/channel/verify"
                                              : "/facebook/verify"),
                                          { id: row.id, version: row.version },
                                        );
                                        await refresh();
                                        choose(row.id);
                                      })
                                    }
                                  >
                                    {row.delivery.receipt.simulated
                                      ? "Check simulated receipt"
                                      : "Recheck " +
                                        row.snapshot.item.channel +
                                        " receipt"}
                                  </Button>
                                )}
                                {row.delivery.receipt.permalink && (
                                  <a
                                    className="link text-sm"
                                    href={row.delivery.receipt.permalink}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Verify on {row.snapshot.item.channel}
                                  </a>
                                )}
                                <a
                                  className="link text-sm"
                                  download={
                                    (net?.network ?? "facebook") +
                                    "-receipt.json"
                                  }
                                  href={
                                    "data:application/json;charset=utf-8," +
                                    encodeURIComponent(
                                      JSON.stringify(
                                        row.delivery.receipt,
                                        null,
                                        2,
                                      ),
                                    )
                                  }
                                >
                                  Export receipt
                                </a>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                      {row.delivery &&
                        !row.snapshot.facebook &&
                        !net &&
                        !approvedHandle && (
                          <p role="status" className="banner">
                            {demo ? "Simulated in WordPress" : site}:{" "}
                            {stateName(row.delivery.status)}.{" "}
                            {row.delivery.reason}
                          </p>
                        )}
                      {(row.snapshot.facebook || net) &&
                        row.delivery?.reason && (
                          <p role="alert" className="banner warn">
                            {row.delivery.reason}
                          </p>
                        )}
                      {row.delivery?.status === "sending" && (
                        <div className="inset stack tight">
                          <p role="status">
                            {stale(row.delivery, row.updated_at)
                              ? "Delivery confirmation is overdue."
                              : "Delivery in progress. Wait for the receipt and refresh the queue in a few minutes."}
                          </p>
                          {owner && stale(row.delivery, row.updated_at) && (
                            <>
                              <p>
                                This delivery stopped responding. Releasing it
                                never resends.
                              </p>
                              <Button
                                className="justify-self-start"
                                onClick={() => settle(row, "release")}
                              >
                                Release stuck delivery
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                      {owner &&
                        (row.snapshot.facebook || net) &&
                        row.delivery?.status === "uncertain" && (
                          <div className="inset stack tight">
                            <p>
                              Open {place} on {row.snapshot.item.channel} and
                              look for this post, including recent activity.
                              Then record what you found.
                            </p>
                            <div className="row">
                              <Button
                                variant="outline"
                                onClick={() => settle(row, "not_sent")}
                              >
                                Not on the {net ? "account" : "Page"}
                              </Button>
                              <Button
                                variant="outline"
                                onClick={() => settle(row, "sent")}
                              >
                                Found on the {net ? "account" : "Page"}
                              </Button>
                            </div>
                          </div>
                        )}
                      {owner &&
                        target &&
                        !remote &&
                        ["uncertain", "conflict"].includes(
                          row.delivery?.status ?? "",
                        ) && (
                          <div className="inset stack tight">
                            <p>
                              {target.platform
                                ? "Look in " +
                                  site +
                                  " for this article, including drafts. Delete any copy of this draft, then record"
                                : "Look in WordPress under Posts, including Trash. Move any copy of this draft to Trash, then record"}{" "}
                              that none is left. You can try again afterwards.
                            </p>
                            <Button
                              variant="outline"
                              className="justify-self-start"
                              onClick={() => settle(row, "not_sent")}
                            >
                              No draft in {site}
                            </Button>
                          </div>
                        )}
                      {remote && (
                        <div className="inset stack tight">
                          <h3>
                            {target?.platform
                              ? site + " article"
                              : "WordPress post #" + remote.id}
                          </h3>
                          {remote.hidden && (
                            <p className="banner warn">
                              Published, but the page did not open for visitors
                              yet. Posts that link to it wait until it does.
                            </p>
                          )}
                          {owner &&
                            target &&
                            ["uncertain", "conflict"].includes(
                              row.delivery?.status ?? "",
                            ) && (
                              <>
                                <p>
                                  Compare the saved ID and approved content with{" "}
                                  {site}. This check only reads the post. A
                                  recovered draft stays unsent.
                                </p>
                                <Button
                                  variant="outline"
                                  onClick={() =>
                                    execute(async () => {
                                      await request(
                                        root + "/wordpress/inspect",
                                        {
                                          id: row.id,
                                          version: row.version,
                                          auth,
                                        },
                                      );
                                      await refresh();
                                      choose(row.id);
                                    })
                                  }
                                >
                                  {demo
                                    ? "Simulate WordPress check"
                                    : "Verify " + site + " post"}
                                </Button>
                              </>
                            )}
                          {!target?.platform && (
                            <p>
                              Revision {remote.revisionId ?? remote.revision}
                              {remote.media
                                ? ", image #" + remote.media
                                : ", no image"}
                            </p>
                          )}
                          {demo ? (
                            <p className="break-all">
                              {remote.link} (simulated)
                            </p>
                          ) : target?.platform ? (
                            row.delivery?.status !== "published" && (
                              <p>
                                The draft is saved in {site}. Open it there to
                                see it in your design.
                              </p>
                            )
                          ) : (
                            <a
                              className="link text-sm"
                              href={
                                target?.site +
                                "/wp-admin/post.php?post=" +
                                remote.id +
                                "&action=edit"
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open in WordPress
                            </a>
                          )}
                          {!demo && row.delivery?.status === "published" && (
                            <a className="link text-sm" href={remote.link}>
                              View permalink
                            </a>
                          )}
                        </div>
                      )}
                      {row.state === "approved" &&
                        !["published", "sending"].includes(
                          row.delivery?.status ?? "",
                        ) && (
                          <div className="row">
                            {owner &&
                              target &&
                              (!row.delivery ||
                                ["draft", "paused"].includes(
                                  row.delivery.status,
                                )) &&
                              (own && !own.live ? (
                                <p>Publishing is turned off on this server.</p>
                              ) : remote &&
                                !demo &&
                                !own &&
                                !queue.stagingPublish ? (
                                <p>
                                  Draft only. Review and publish it in WordPress
                                  yourself.
                                </p>
                              ) : catalog?.site === target.site ? (
                                <Button
                                  onClick={() =>
                                    act(row, remote ? "publish" : "draft")
                                  }
                                >
                                  {demo ? "Simulate " : ""}
                                  {remote
                                    ? own
                                      ? "Publish now"
                                      : "Publish on staging"
                                    : own
                                      ? "Create " + site + " draft"
                                      : "Create staging draft"}
                                </Button>
                              ) : (
                                <p>
                                  Check the reviewed connection before delivery.
                                </p>
                              ))}
                            {(assigned || owner) && (
                              <Button
                                variant="outline"
                                onClick={() => act(row, "revoke")}
                              >
                                Revoke approval
                              </Button>
                            )}
                          </div>
                        )}
                    </section>
                    {needsPanel && panel(row.snapshot.item.channel)}
                    <section className="card stack">
                      <div className="row between">
                        <h2>Exact content</h2>
                        <span className="row gap-4!">
                          <a
                            className="link text-sm"
                            download={row.snapshot.item.slug + ".html"}
                            href={
                              "data:text/html;charset=utf-8," +
                              encodeURIComponent(exportHtml(row.snapshot.item))
                            }
                          >
                            Export HTML
                          </a>
                          {row.snapshot.item.channel !== "WordPress" && (
                            <a
                              className="link text-sm"
                              download={row.snapshot.item.slug + ".txt"}
                              href={
                                "data:text/plain;charset=utf-8," +
                                encodeURIComponent(
                                  (row.snapshot.item.channel === "Pinterest"
                                    ? row.snapshot.item.title + "\n\n"
                                    : "") +
                                    caption +
                                    "\n\n" +
                                    row.snapshot.item.cta,
                                )
                              }
                            >
                              Export caption
                            </a>
                          )}
                        </span>
                      </div>
                      {row.snapshot.item.graphic && (
                        <figure>
                          <img
                            className="shot max-w-md"
                            src={root + "/" + row.id + "/image"}
                            alt={row.snapshot.item.graphic.alt}
                          />
                          <figcaption className="hint mt-1.5">
                            Image alt text: {row.snapshot.item.graphic.alt}
                          </figcaption>
                        </figure>
                      )}
                      {row.snapshot.item.channel === "WordPress" ? (
                        <>
                          <p>{row.snapshot.item.excerpt}</p>
                          <div
                            className="prose"
                            dangerouslySetInnerHTML={{
                              __html: html(row.snapshot.item),
                            }}
                          />
                        </>
                      ) : (
                        <div className="post max-w-xl">
                          <header>
                            <span className="avatar" aria-hidden>
                              {place.replace("@", "").slice(0, 1)}
                            </span>
                            <div>
                              <b>{place}</b>
                              <small>
                                {row.snapshot.item.graphic
                                  ? "Photo post"
                                  : "Text and link"}
                              </small>
                            </div>
                          </header>
                          <p className="copy">{caption}</p>
                          <footer>
                            {row.snapshot.article ? (
                              "Links to the published address of: " +
                              row.snapshot.article.title
                            ) : (
                              <>
                                {bound === "google" || net?.network === "google"
                                  ? "Learn more button opens "
                                  : bound === "pinterest" ||
                                      net?.network === "pinterest"
                                    ? "Pin opens "
                                    : "Link "}
                                <code className="break-all">
                                  {row.snapshot.item.cta}
                                </code>
                              </>
                            )}
                          </footer>
                        </div>
                      )}
                      {demo && remote && (
                        <details className="more">
                          <summary>Open simulated staging post</summary>
                          <article className="stack">
                            <h3>{row.snapshot.item.title}</h3>
                            {row.snapshot.item.graphic && (
                              <img
                                className="shot"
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
                      <details className="more">
                        <summary>Technical details</summary>
                        <dl className="facts">
                          <div>
                            <dt>Slug</dt>
                            <dd>{row.snapshot.item.slug}</dd>
                          </div>
                          {target && (
                            <>
                              <div>
                                <dt>Author</dt>
                                <dd>{target.author.name}</dd>
                              </div>
                              <div>
                                <dt>Category and tag</dt>
                                <dd>
                                  {target.category?.name ?? "Default category"},{" "}
                                  {target.tag?.name ?? "no tag"}
                                </dd>
                              </div>
                            </>
                          )}
                          <div>
                            <dt>Snapshot</dt>
                            <dd className="break-all font-normal!">
                              {row.hash}
                            </dd>
                          </div>
                        </dl>
                      </details>
                      <details className="more">
                        <summary>Activity history</summary>
                        <div className="divided">
                          {row.history.map((e) => (
                            <p key={e.id}>
                              <strong>
                                {e.action === "handed_over"
                                  ? "Given to another reviewer"
                                  : stateName(e.action)}
                              </strong>{" "}
                              {when(e.at)}
                              {e.text && (
                                <span className="block">{e.text}</span>
                              )}
                            </p>
                          ))}
                        </div>
                      </details>
                    </section>
                    {(row.state === "in_review" ||
                      row.history.some((e) => e.action === "comment")) && (
                      <section className="card stack">
                        <h2>Comments</h2>
                        {row.history
                          .filter((e) => e.action === "comment" && !e.parent)
                          .map((e) => (
                            <article className="inset stack tight" key={e.id}>
                              <strong className="text-sm">{e.text}</strong>
                              {row.history
                                .filter(
                                  (v) =>
                                    v.action === "comment" && v.parent === e.id,
                                )
                                .map((v) => (
                                  <p
                                    key={v.id}
                                    className="border-l-2 border-border pl-3"
                                  >
                                    {v.text}
                                  </p>
                                ))}
                              {!open.includes(e) ? (
                                <Pill tone="good">Resolved</Pill>
                              ) : row.state === "in_review" ? (
                                <div className="row">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => reply(e.id)}
                                  >
                                    Reply
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => act(row, "resolve", e.id)}
                                  >
                                    Resolve
                                  </Button>
                                </div>
                              ) : null}
                            </article>
                          ))}
                        {row.state === "in_review" && (
                          <>
                            <label>
                              {thread ? "Thread reply" : "Review comment"}
                              <textarea
                                maxLength={1200}
                                value={note}
                                onChange={(e) => comment(e.target.value)}
                              />
                            </label>
                            <div className="row">
                              <Button
                                variant="outline"
                                disabled={!typed}
                                onClick={() => act(row, "comment")}
                              >
                                Add comment
                              </Button>
                              {thread && (
                                <Button
                                  variant="ghost"
                                  onClick={() => reply("")}
                                >
                                  Stop replying
                                </Button>
                              )}
                            </div>
                            {assigned ? (
                              <div className="action-bar">
                                <Button
                                  disabled={!!open.length || typed}
                                  onClick={() => act(row, "approve")}
                                >
                                  <Check aria-hidden />
                                  Approve selected
                                </Button>
                                <Button
                                  variant="outline"
                                  onClick={() => act(row, "changes_requested")}
                                >
                                  Request changes
                                </Button>
                                <Button
                                  variant="danger"
                                  onClick={() => act(row, "reject")}
                                >
                                  Reject
                                </Button>
                                {(!!open.length || typed) && (
                                  <span className="hint self-center">
                                    {typed
                                      ? "Your comment goes with your request or your rejection. To approve, clear it first."
                                      : "Resolve open comments to approve."}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <p className="hint">
                                {waitingFor
                                  ? "Waiting for " + waitingFor + " to decide."
                                  : "Only the assigned reviewer can decide."}
                              </p>
                            )}
                            {owner && queue.reviewers.length > 1 && (
                              <label className="max-w-sm">
                                Somebody else should decide
                                <select
                                  key={row.id + row.version}
                                  defaultValue=""
                                  onChange={(e) => {
                                    const seat = e.target.value;
                                    if (!seat) return;
                                    void execute(async () => {
                                      await request(root + "/reviewer", {
                                        id: row.id,
                                        version: row.version,
                                        reviewer: seat,
                                      });
                                      await refresh();
                                      notify(
                                        "Given to " +
                                          queue.reviewers.find(
                                            (r) => r.id === seat,
                                          )?.email +
                                          ".",
                                        true,
                                      );
                                    });
                                  }}
                                >
                                  <option value="">Choose a person</option>
                                  {queue.reviewers
                                    .filter((r) => r.id !== row.reviewer)
                                    .map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.email}
                                      </option>
                                    ))}
                                </select>
                              </label>
                            )}
                          </>
                        )}
                      </section>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </fieldset>
      )}
    </main>
  );
}
