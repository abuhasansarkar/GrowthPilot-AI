"use client";
import { useState, useEffect, useRef } from "react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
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
import { Artwork } from "./art";
import "../plan/styles.css";
import "./studio.css";
export function Editor({ wid, cid }: { wid: string; cid: string }) {
  const root = "/v1/workspaces/" + wid + "/campaigns/" + cid + "/studio";
  const [data, setData] = useState<Studio>(),
    [draft, setDraft] = useState<Pack>(),
    [index, choose] = useState(0),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [compare, select] = useState(0),
    [proposal, propose] = useState<Item>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const writing = useRef(false);
  useEffect(() => {
    let active = true;
    request<Studio>(root)
      .then((d) => {
        if (active) {
          setData(d);
          setDraft(
            d.versions[0]?.campaign_revision === d.revision
              ? d.versions[0].snapshot
              : undefined,
          );
        }
      })
      .catch((e) => fail(e.message));
    return () => {
      active = false;
      clearTimeout(timer.current);
    };
  }, [root]);
  const latest = data?.versions[0];
  const item = draft?.items[index];
  const pending = draft !== latest?.snapshot;
  const problem = data && draft ? validatePack(draft, data.campaign) : "";
  async function save(snapshot?: Pack) {
    clearTimeout(timer.current);
    if (!data || writing.current) return;
    writing.current = true;
    setBusy(true);
    fail("");
    try {
      const v = await request<Version>(root, {
        revision: latest?.revision ?? 0,
        campaignRevision: data.revision,
        snapshot,
      });
      setData({ ...data, versions: [v, ...data.versions].slice(0, 30) });
      setDraft(v.snapshot);
      select(0);
      propose(undefined);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  function update(next: Pack) {
    setDraft(next);
    fail("");
    propose(undefined);
    clearTimeout(timer.current);
    if (data && !validatePack(next, data.campaign))
      timer.current = setTimeout(() => void save(next), 1200);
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
  return (
    <main className="planner studio">
      <a href={"/workspace/plan/" + wid}>Campaign planner</a>
      <p className="tag">
        {data ? data.name + " / Draft only" : error ? "Unavailable" : "Loading"}
      </p>
      <h1>Content Studio</h1>
      {(error || problem) && (
        <p role="alert" className="notice">
          {error || problem}
        </p>
      )}
      {data && !draft && (
        <section className="box">
          <h2>{data.campaign.plan?.service}</h2>
          <p>
            Prepare {data.campaign.plan?.credits} source-backed drafts from the
            saved plan. Local templates only.
          </p>
          <Button disabled={busy} onClick={() => save()}>
            Generate drafts
          </Button>
        </section>
      )}
      {data && item && draft && (
        <fieldset disabled={busy}>
          <div className="tools">
            {draft.items.map((v, i) => (
              <Button
                key={i}
                disabled={pending}
                variant={index === i ? "default" : "outline"}
                onClick={() => {
                  choose(i);
                  propose(undefined);
                }}
              >
                {v.channel} / {v.date}
              </Button>
            ))}
          </div>
          <div className="tools">
            <strong role="status">
              {busy
                ? "Saving..."
                : pending
                  ? "Unsaved changes"
                  : "Saved version " + latest?.revision}
            </strong>
            <Button
              disabled={!pending || !!problem}
              onClick={() => save(draft)}
            >
              Save now
            </Button>
            <Button
              variant="outline"
              disabled={!pending && !data.versions[1]}
              onClick={() => {
                clearTimeout(timer.current);
                if (pending) {
                  setDraft(latest?.snapshot);
                  fail("");
                } else void save(data.versions[1]?.snapshot);
              }}
            >
              Undo
            </Button>
            {!pending && (
              <a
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
              </a>
            )}
            <Button disabled={pending || !!problem} onClick={download}>
              Export Markdown
            </Button>
          </div>
          <div className="layout">
            <section className="box">
              <h2>{item.channel} draft</h2>
              <label>
                Title
                <input
                  value={item.title}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              {item.channel === "WordPress" && (
                <>
                  {(["slug", "excerpt", "description"] as const).map((k) => (
                    <label key={k}>
                      {k}
                      <input
                        value={item[k]}
                        onChange={(e) => edit({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  <details>
                    <summary>Outline</summary>
                    {item.outline.map((h) => (
                      <p key={h}>{h}</p>
                    ))}
                  </details>
                </>
              )}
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
              <small>
                {lengthOf(item)} / {limits[item.channel]} characters
                {linkApart(item.channel)
                  ? ", link not counted"
                  : item.channel === "Threads"
                    ? " including tracked link"
                    : " including CTA"}
              </small>
              <div className="tools">
                <Button
                  variant="outline"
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
                  onClick={() => suggest({ short: !item.short })}
                >
                  {item.short ? "Expand" : "Shorten"}
                </Button>
                <Button
                  variant="outline"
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
                  onClick={() => suggest({ variation: item.variation + 1 })}
                >
                  Regenerate selected
                </Button>
              </div>
              <small>
                Transformations rebuild this item from its source template.
                Manual wording is excluded. Review before replacing.
              </small>
              {proposal && (
                <div className="week">
                  <h3>{proposal.title}</h3>
                  <p className="copy">{body(proposal)}</p>
                  <div className="tools">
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
              <details>
                <summary>Folder, tags &amp; idea backlog</summary>
                {(["folder", "tags", "ideas"] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <textarea
                      value={draft[k]}
                      onChange={(e) =>
                        update({ ...draft, [k]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </details>
            </section>
            <section className="box">
              <p className="tag">
                {item.channel} preview / {item.date}
              </p>
              <h2>{item.channel === "WordPress" ? item.title : data.name}</h2>
              <p className="copy">{body(item)}</p>
              <a
                href={
                  item.cta.startsWith("https://harbor-wash.test/")
                    ? root + "/demo/cta"
                    : item.cta
                }
                target="_blank"
                rel="noreferrer"
              >
                {item.cta}
              </a>
              <p>
                Source v{item.sourceVersion} &middot;{" "}
                <a
                  href={
                    item.source.startsWith("https://harbor-wash.test/")
                      ? root + "/demo/source"
                      : item.source
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.source}
                </a>
              </p>
              <small>
                {item.warnings.join(" ")}{" "}
                {item.source.includes(".test/")
                  ? "Demo URLs resolve only inside the fixture."
                  : ""}
              </small>
              {item.graphic && <p>Attached: {item.graphic.alt}</p>}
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
              <label>
                Compare versions
                <select
                  value={compare}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  <option value={0}>Choose an earlier version</option>
                  {data.versions.slice(1).map((v) => (
                    <option key={v.revision} value={v.revision}>
                      Version {v.revision} /{" "}
                      {new Date(v.created_at).toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
              {old && old.items[index] && (
                <article className="week">
                  <h3>{old.items[index].title}</h3>
                  <p className="copy">{body(old.items[index])}</p>
                  <Button disabled={pending} onClick={() => save(old)}>
                    Restore entire version
                  </Button>
                </article>
              )}
            </section>
          </div>
        </fieldset>
      )}
    </main>
  );
}
