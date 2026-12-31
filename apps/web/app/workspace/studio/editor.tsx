"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Download, Undo2, WandSparkles } from "lucide-react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  blocks,
  type Studio,
  type Version,
  type Pack,
  type Item,
  generate,
  body,
  lengthOf,
  limits,
  validatePack,
  linkApart,
} from "../../../../../packages/contracts/studio";
import { articleSections } from "../../../../../packages/contracts/review";
import { Assistant } from "../assistant";
import { useGuard, useWhen, useShell } from "../shell";
import { ChannelIcon, Loading, PageHead, Pill } from "../ui";
import { Artwork, Attached } from "./art";
const fields = {
  slug: "Web address (slug)",
  excerpt: "Excerpt",
  description: "Search description",
  folder: "Folder",
  tags: "Tags",
  ideas: "Ideas for later",
};
export function Editor({ wid, cid }: { wid: string; cid: string }) {
  const when = useWhen();
  const { current } = useShell();
  const root = "/v1/workspaces/" + wid + "/campaigns/" + cid + "/studio";
  const [data, setData] = useState<Studio>(),
    [draft, setDraft] = useState<Pack>(),
    [saved, setSaved] = useState<Pack>(),
    [index, choose] = useState(0),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [error, fail] = useState(""),
    [compare, select] = useState(0),
    [proposal, propose] = useState<Item>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const writing = useRef(false);
  // A save ends while somebody keeps writing, so it needs the newest values.
  const live = useRef<{ open: boolean; revision: number; draft?: Pack }>({
    open: false,
    revision: 0,
  });
  function put(next: Pack | undefined) {
    live.current.draft = next;
    setDraft(next);
  }
  useEffect(() => {
    const now = live.current;
    let active = true;
    now.open = true;
    request<Studio>(root)
      .then((d) => {
        if (active) {
          const last = d.versions[0];
          now.revision = last?.revision ?? 0;
          setData(d);
          const start =
            last?.campaign_revision === d.revision ? last.snapshot : undefined;
          put(start);
          setSaved(start);
        }
      })
      .catch((e) => fail(e.message));
    return () => {
      active = false;
      now.open = false;
      clearTimeout(timer.current);
    };
  }, [root]);
  const latest = data?.versions[0];
  const item = draft?.items[index];
  const pending = draft !== saved;
  useGuard(
    !!draft && pending,
    "This draft has changes that are not saved yet. Leave without them?",
  );
  const problem = data && draft ? validatePack(draft, data.campaign) : "";
  // The text of the page is saved in the background and stays as it is, because
  // somebody may still be writing. Only another text locks and fills the form.
  async function save(snapshot?: Pack, replace = !snapshot) {
    clearTimeout(timer.current);
    if (!data || writing.current) return;
    writing.current = true;
    (replace ? setBusy : setSaving)(true);
    fail("");
    try {
      const v = await request<Version>(root, {
        revision: live.current.revision,
        campaignRevision: data.revision,
        snapshot,
      });
      live.current.revision = v.revision;
      setData((d) => d && { ...d, versions: [v, ...d.versions].slice(0, 30) });
      if (replace) {
        put(v.snapshot);
        setSaved(v.snapshot);
        select(0);
        propose(undefined);
      } else {
        setSaved(snapshot);
        // What was written in the meantime follows with the next version.
        if (live.current.draft !== snapshot) later();
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      writing.current = false;
      setBusy(false);
      setSaving(false);
    }
  }
  function later() {
    clearTimeout(timer.current);
    const { open, draft: next } = live.current;
    if (open && data && next && !validatePack(next, data.campaign))
      timer.current = setTimeout(() => void save(next), 1200);
  }
  function update(next: Pack) {
    put(next);
    fail("");
    propose(undefined);
    later();
  }
  function edit(patch: Partial<Item>) {
    if (draft)
      update({
        ...draft,
        items: draft.items.map((i, j) =>
          j === index ? { ...i, ...patch } : i,
        ),
      });
  }
  function suggest(patch: Partial<Item>) {
    if (data && item)
      propose(generate(data.campaign, index, { ...item, ...patch }));
  }
  function download() {
    if (!item || !draft) return;
    const content = [
      "# " + item.title,
      body(item),
      "[Service](" + item.source + ")",
      "[Contact](" + item.cta + ")",
    ].join("\n\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([content], { type: "text/markdown" }),
    );
    a.download = item.slug + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const old = data?.versions.find((v) => v.revision === compare)?.snapshot;
  const demo = (url: string, name: string) =>
    url.startsWith("https://harbor-wash.test/") ? root + "/demo/" + name : url;
  return (
    <main className="page">
      <PageHead
        over={
          <Link className="hover:underline" href={"/workspace/studio/" + wid}>
            All campaigns
          </Link>
        }
        title="Content Studio"
      >
        {data
          ? data.campaign.brief.goal ||
            "Write and check every post before you ask for a review."
          : ""}
      </PageHead>
      {(error || problem) && (
        <p role="alert" className="banner bad">
          {error || problem}
        </p>
      )}
      {!data && !error && <Loading rows={2} />}
      {data && !draft && (
        <section className="card stack max-w-2xl">
          <h2>{data.campaign.plan?.service ?? "This campaign has no plan"}</h2>
          <p>
            {data.versions.length
              ? "The plan changed after the last drafts. Generate new drafts from the saved plan."
              : "Prepare " +
                (data.campaign.plan?.credits ?? 0) +
                " drafts from the saved plan and your approved facts. Everything stays a draft until a reviewer approves it."}
          </p>
          <Button
            className="justify-self-start"
            disabled={busy}
            onClick={() => save()}
          >
            <WandSparkles aria-hidden />
            Generate drafts
          </Button>
        </section>
      )}
      {data && item && draft && (
        <fieldset disabled={busy}>
          <div className="savebar">
            <strong role="status">
              <Pill tone={pending ? "warn" : "good"}>
                {busy || saving
                  ? "Saving…"
                  : pending
                    ? "Unsaved changes"
                    : "Saved version " + latest?.revision}
              </Pill>
            </strong>
            {pending && (
              <Button
                disabled={saving || !!problem}
                onClick={() => save(draft)}
              >
                Save now
              </Button>
            )}
            <Button
              variant="outline"
              disabled={saving || (!pending && !data.versions[1])}
              onClick={() => {
                clearTimeout(timer.current);
                if (pending) {
                  put(saved);
                  fail("");
                } else void save(data.versions[1]?.snapshot, true);
              }}
            >
              <Undo2 aria-hidden />
              Undo
            </Button>
            <Button
              variant="outline"
              disabled={pending || !!problem}
              onClick={download}
            >
              <Download aria-hidden />
              Export Markdown
            </Button>
            {!pending && (
              <Link
                className="btn-link primary"
                prefetch={false}
                href={
                  "/workspace/reviews/" +
                  wid +
                  "?campaign=" +
                  cid +
                  "&slot=" +
                  index
                }
              >
                Send for review
                <ArrowRight size={16} aria-hidden />
              </Link>
            )}
          </div>
          <div className="studio-grid">
            <nav className="card drafts" aria-label="Drafts">
              {draft.items.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  className="item"
                  disabled={pending}
                  aria-pressed={index === i}
                  onClick={() => {
                    choose(i);
                    propose(undefined);
                  }}
                >
                  <ChannelIcon name={v.channel} />
                  <span>
                    <b>
                      {channelName(v.channel)}, {when(v.date)}
                    </b>
                    <small className="line-clamp-2">{v.title}</small>
                  </span>
                </button>
              ))}
            </nav>
            <div className="stack">
              {/* It works on the saved text. It keeps its place meanwhile, so the
                  draft below does not jump while somebody is writing. */}
              {latest && !proposal && (
                <div inert={pending || busy}>
                  <Assistant
                    key={cid + ":" + index + ":" + latest.revision}
                    endpoint={
                      "/v1/workspaces/" + wid + "/campaigns/" + cid + "/assist"
                    }
                    revision={data.revision}
                    paid={!!data.marketingAI && current?.role === "owner"}
                    drafts={{
                      items: draft.items,
                      slot: index,
                      version: latest.revision,
                    }}
                    onApply={(result) => {
                      if (result.kind === "copy")
                        edit({
                          title: result.title,
                          description: result.description,
                          excerpt: result.excerpt,
                          outline: result.outline,
                          blocks: blocks(result.paragraphs.join("\n\n")),
                        });
                    }}
                  />
                </div>
              )}
              <section className="card stack">
                <h2>
                  <ChannelIcon name={item.channel} />
                  {channelName(item.channel)} draft
                </h2>
                <label>
                  Title
                  <input
                    value={item.title}
                    onChange={(e) => edit({ title: e.target.value })}
                  />
                </label>
                <label>
                  Draft text
                  <textarea
                    rows={12}
                    value={body(item)}
                    onChange={(e) =>
                      edit({
                        blocks: {
                          type: "doc",
                          content: [
                            {
                              type: "paragraph",
                              content: [{ type: "text", text: e.target.value }],
                            },
                          ],
                        },
                      })
                    }
                  />
                </label>
                <p className="hint -mt-2">
                  {lengthOf(item)} / {limits[item.channel]} characters
                  {linkApart(item.channel)
                    ? ", link not counted"
                    : item.channel === "Threads"
                      ? " including tracked link"
                      : " including CTA"}
                </p>
                {item.channel === "WordPress" && (
                  <details className="more">
                    <summary>Search and web address</summary>
                    <div className="stack">
                      {(["slug", "excerpt", "description"] as const).map(
                        (k) => (
                          <label key={k}>
                            {fields[k]}
                            <input
                              value={item[k]}
                              onChange={(e) => edit({ [k]: e.target.value })}
                            />
                          </label>
                        ),
                      )}
                      <div>
                        <h3>Outline</h3>
                        <ol className="list-decimal pl-5 text-sm">
                          {item.outline.map((h) => (
                            <li key={h}>{h}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  </details>
                )}
                <div className="more stack tight">
                  <h3>Rewrite this post</h3>
                  <div className="row">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        suggest({
                          tone: item.tone === "Helpful" ? "Direct" : "Helpful",
                        })
                      }
                    >
                      Tone: {item.tone}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => suggest({ short: !item.short })}
                    >
                      {item.short ? "Expand" : "Shorten"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        suggest({
                          language:
                            item.language === "English" ? "Spanish" : "English",
                        })
                      }
                    >
                      Translate to{" "}
                      {item.language === "English" ? "Spanish" : "English"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => suggest({ variation: item.variation + 1 })}
                    >
                      Regenerate selected
                    </Button>
                  </div>
                  <p className="hint">
                    You see a suggestion first. It starts again from the source,
                    so your own wording is not carried over.
                  </p>
                </div>
                {proposal && (
                  <div className="inset stack tight" aria-live="polite">
                    <h3>{proposal.title}</h3>
                    <p className="copy">{body(proposal)}</p>
                    <div className="row">
                      <Button onClick={() => edit(proposal)}>
                        Replace selected draft
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => propose(undefined)}
                      >
                        Discard suggestion
                      </Button>
                    </div>
                  </div>
                )}
              </section>
              <Artwork
                key={index + ":" + JSON.stringify(item.graphic)}
                root={root}
                value={item.graphic}
                start={item.channel === "Pinterest" ? "tall" : "wide"}
                attach={(graphic) =>
                  edit({
                    graphic,
                    assetIds: graphic
                      ? [graphic.photo, ...(graphic.logo ? [graphic.logo] : [])]
                      : [],
                  })
                }
              />
              <details className="card">
                <summary className="font-semibold">
                  Folder, tags and ideas
                </summary>
                <div className="stack mt-4">
                  {(["folder", "tags", "ideas"] as const).map((k) => (
                    <label key={k}>
                      {fields[k]}
                      <textarea
                        rows={k === "ideas" ? 4 : 1}
                        value={draft[k]}
                        onChange={(e) =>
                          update({ ...draft, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
              </details>
            </div>
            <div className="stack">
              <section className="stack tight" aria-label="Preview">
                <h2 className="text-[15px]!">Preview for {when(item.date)}</h2>
                <div className="post">
                  <header>
                    <span className="avatar" aria-hidden>
                      {data.name.slice(0, 1)}
                    </span>
                    <div>
                      <b>{data.name}</b>
                      <small>{channelName(item.channel)}</small>
                    </div>
                  </header>
                  {item.channel === "WordPress" ? (
                    <article className="stack tight [overflow-wrap:anywhere]">
                      <h2>{item.title}</h2>
                      {articleSections(item).map(({ heading, text }, i) => (
                        <div key={i}>
                          {heading && (
                            <h3 className="mt-3 mb-1 font-semibold">
                              {heading}
                            </h3>
                          )}
                          <p className="whitespace-pre-line leading-relaxed">
                            {text}
                          </p>
                        </div>
                      ))}
                    </article>
                  ) : (
                    <p className="copy">{body(item)}</p>
                  )}
                  {item.graphic && (
                    <Attached
                      key={JSON.stringify(item.graphic)}
                      root={root}
                      value={item.graphic}
                    />
                  )}
                  <footer>
                    {item.channel === "WordPress" && (
                      <>
                        <a
                          className="link"
                          href={demo(item.source, "source")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Service details
                        </a>
                        {" · "}
                      </>
                    )}
                    <a
                      className="link"
                      href={demo(item.cta, "cta")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.channel === "WordPress" ? "Contact" : item.cta}
                    </a>
                  </footer>
                </div>
              </section>
              <section className="card stack tight">
                <h2>Source check</h2>
                <p>
                  Written from version {item.sourceVersion} of{" "}
                  <a
                    className="link"
                    href={demo(item.source, "source")}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.source}
                  </a>
                </p>
                <p>
                  {item.warnings.join(" ")}{" "}
                  {item.source.includes(".test/")
                    ? "Demo URLs resolve only inside the fixture."
                    : ""}
                </p>
              </section>
              {data.versions.length > 1 && (
                <section className="card stack">
                  <label>
                    Compare versions
                    <select
                      value={compare}
                      onChange={(e) => select(Number(e.target.value))}
                    >
                      <option value={0}>Choose an earlier version</option>
                      {data.versions.slice(1).map((v) => (
                        <option key={v.revision} value={v.revision}>
                          Version {v.revision}, {when(v.created_at)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {old && old.items[index] && (
                    <article className="inset stack tight">
                      <h3>{old.items[index].title}</h3>
                      <p className="copy">{body(old.items[index])}</p>
                      <Button
                        variant="outline"
                        className="justify-self-start"
                        disabled={pending}
                        onClick={() => save(old, true)}
                      >
                        Restore entire version
                      </Button>
                    </article>
                  )}
                </section>
              )}
            </div>
          </div>
        </fieldset>
      )}
    </main>
  );
}
