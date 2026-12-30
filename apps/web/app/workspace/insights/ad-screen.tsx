"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Megaphone } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  formats,
  type AdDesk,
  type AdView,
  type Format,
} from "../../../../../packages/contracts/economics";
import { readNumber } from "../../../../../packages/contracts/outcomes";
import { usd } from "../../../../../packages/contracts/strategy";
import { useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import css from "./ads.module.css";
const checks = {
  creative: "The text and picture idea are right",
  targeting: "The audience is right and allowed",
  claims: "Every claim is true and approved",
  spend: "This budget is acceptable",
} as const;
const lines = (value: string) =>
  value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
export function AdScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Ad previews">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
type Panel = Resource<AdDesk> & { data: AdDesk };
function Workspace({ wid }: { wid: string }) {
  const desk = useResource<AdDesk>("/v1/workspaces/" + wid + "/ads");
  const [editing, edit] = useState<AdView>();
  const { data } = desk;
  return (
    <main className="page stack">
      <PageHead
        title="Ad previews"
        over={
          <Link
            href={"/workspace/insights/" + wid + "/economics"}
            className="link inline-flex items-center gap-1"
          >
            <ArrowLeft size={15} aria-hidden /> Ad costs
          </Link>
        }
      >
        Prepare and approve paid ads. Nothing here is sent to an ad account and
        no money is spent.
      </PageHead>
      <Messages {...desk} retry={() => void desk.load()} />
      {!data && !desk.error && <Loading />}
      {data && !data.sites.length && (
        <Empty title="Verify your website first" icon={Megaphone}>
          <p>An ad may only link to a website you own.</p>
          <Link className="btn-link" href={"/workspace/brand/" + wid}>
            Open Brand Hub
          </Link>
        </Empty>
      )}
      {data && !!data.sites.length && (
        <div className={css.split}>
          <section className="stack" aria-labelledby="ads-title">
            <h2 id="ads-title">Previews</h2>
            {!data.ads.length && (
              <Empty title="No preview yet" icon={Megaphone}>
                <p>Write the first one with the form.</p>
              </Empty>
            )}
            {data.ads.map((ad) => (
              <Ad key={ad.id} ad={ad} panel={{ ...desk, data }} edit={edit} />
            ))}
          </section>
          <Editor
            key={desk.version + (editing?.id ?? "")}
            old={editing}
            done={() => edit(undefined)}
            panel={{ ...desk, data }}
          />
        </div>
      )}
    </main>
  );
}
function Preview({ ad }: { ad: AdView }) {
  const { draft } = ad,
    { hostname } = new URL(draft.url);
  if (draft.format === "Google Search")
    return (
      <div className={css.preview}>
        <small>
          <b>Sponsored</b> · {hostname}
        </small>
        <p className={css.title}>{draft.headlines.slice(0, 3).join(" | ")}</p>
        <p>{draft.texts.slice(0, 2).join(" ")}</p>
      </div>
    );
  return (
    <div className={css.preview}>
      <small>
        <b>Sponsored</b> · {draft.format}
      </small>
      <p>{draft.texts[0]}</p>
      <div className={css.picture}>
        Add your approved picture in the ad tool
      </div>
      <small>{hostname}</small>
      <p className={css.title}>{draft.headlines[0]}</p>
    </div>
  );
}
function Ad({
  ad,
  panel,
  edit,
}: {
  ad: AdView;
  panel: Panel;
  edit: (ad: AdView) => void;
}) {
  const { data, busy, send, mark, dirty } = panel,
    when = useWhen();
  const { draft } = ad,
    version = { id: ad.id, revision: ad.revision };
  function download() {
    const link = document.createElement("a");
    link.download = "ad-preview.json";
    link.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              status: "Approved preview. Not sent to any ad account.",
              approved: ad.approved,
              ...draft,
              dailyBudgetUsd: draft.daily / 100,
              daily: undefined,
              audience:
                data.audiences.find((a) => a.id === draft.audience)?.name ??
                null,
              landingPage: ad.landing,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <article className="card stack">
      <div className="row between">
        <h3>{draft.name}</h3>
        <Pill tone={ad.approved ? "good" : "warn"}>
          {ad.approved ? "Approved" : "Needs approval"}
        </Pill>
      </div>
      <Preview ad={ad} />
      <p>
        {draft.format} · {usd(draft.daily)} a day for {draft.days} days, up to{" "}
        <b>{usd(draft.daily * draft.days)}</b>
        {draft.audience &&
          " · " +
            (data.audiences.find((a) => a.id === draft.audience)?.name ??
              "Archived audience")}
      </p>
      {ad.notes.map((n) => (
        <p key={n} className="banner warn">
          {n}
        </p>
      ))}
      <p className="hint break-all">Landing page: {ad.landing}</p>
      {ad.approved ? (
        <p className="hint">
          Approved {when(ad.approved)}. A change to the text or to a brand fact
          ends the approval.
        </p>
      ) : (
        <form
          className="inset stack tight"
          onSubmit={onSubmit(
            () =>
              void send(
                {
                  action: "approve",
                  ...version,
                  signoff: Object.fromEntries(
                    Object.keys(checks).map((k) => [k, true]),
                  ),
                },
                "Preview approved. You can export it.",
              ),
          )}
        >
          <fieldset disabled={busy} className="stack tight">
            <legend className="font-semibold">Approve four things</legend>
            {Object.entries(checks).map(([key, label]) => (
              <label key={key} className="row">
                <input type="checkbox" required name={key} />
                {label}
              </label>
            ))}
            <div>
              <Button type="submit">Approve preview</Button>
            </div>
          </fieldset>
        </form>
      )}
      <div className="row">
        {ad.approved && (
          <Button variant="outline" size="sm" onClick={download}>
            <Download aria-hidden /> Export
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            if (dirty && !confirm("Discard your unsaved changes?")) return;
            mark(false);
            edit(ad);
          }}
        >
          Edit
        </Button>
        {ad.approved && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              void send(
                { action: "withdraw", ...version },
                "Approval withdrawn.",
              )
            }
          >
            Withdraw approval
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            if (confirm("Archive “" + draft.name + "”?"))
              void send({ action: "archive", ...version }, "Preview archived.");
          }}
        >
          Archive
        </Button>
      </div>
    </article>
  );
}
function Editor({
  old,
  done,
  panel,
}: {
  old?: AdView;
  done: () => void;
  panel: Panel;
}) {
  const { data, busy, send, mark, fail } = panel;
  const [format, choose] = useState<Format>(
    old?.draft.format ?? "Google Search",
  );
  const rule = formats[format],
    many = rule.headlines[1] > 1;
  const limit = (r: { max: number; soft?: number }) =>
    "Up to " +
    r.max +
    " characters" +
    (r.soft ? ", best within " + r.soft : "") +
    ".";
  return (
    <form
      className="card stack"
      onChange={() => mark(true)}
      onSubmit={onSubmit((f) => {
        const daily = readNumber(text(f, "daily"), true);
        if (!daily || daily < 100)
          return fail("Enter a daily budget of at least 1.00 USD.");
        void send(
          {
            action: "save",
            id: old?.id ?? crypto.randomUUID(),
            revision: old?.revision ?? 0,
            draft: {
              format,
              name: text(f, "name"),
              url: text(f, "url"),
              audience: text(f, "audience") || null,
              headlines: many
                ? lines(text(f, "headlines"))
                : [text(f, "headlines")],
              texts: many ? lines(text(f, "texts")) : [text(f, "texts")],
              daily,
              days: Number(text(f, "days")),
            },
          },
          "Preview saved. It needs your approval.",
        ).then((saved) => saved && done());
      })}
    >
      <h2>{old ? "Edit preview" : "New preview"}</h2>
      <label>
        Format
        <select
          value={format}
          onChange={(e) => choose(e.target.value as Format)}
        >
          {Object.keys(formats).map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <label>
        Name
        <input
          autoFocus={!!old}
          name="name"
          required
          maxLength={80}
          defaultValue={old?.draft.name}
        />
      </label>
      <label>
        {many ? "Headlines, one per line" : "Headline"}
        <textarea
          name="headlines"
          required
          rows={many ? 5 : 2}
          defaultValue={old?.draft.headlines.join("\n")}
        />
        <small className="hint">
          {many && "3 to 15 headlines. "}
          {limit(rule.headline)}
        </small>
      </label>
      <label>
        {many ? "Descriptions, one per line" : "Main text"}
        <textarea
          name="texts"
          required
          rows={4}
          defaultValue={old?.draft.texts.join("\n")}
        />
        <small className="hint">
          {many && "2 to 4 descriptions. "}
          {limit(rule.text)}
        </small>
      </label>
      <label>
        Landing page
        <input
          name="url"
          type="url"
          required
          maxLength={500}
          defaultValue={old?.draft.url ?? data.sites[0] + "/"}
        />
      </label>
      <label>
        Audience
        <select name="audience" defaultValue={old?.draft.audience ?? ""}>
          <option value="">Not chosen</option>
          {data.audiences.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <div className="fields">
        <label>
          Daily budget in USD
          <input
            name="daily"
            required
            inputMode="decimal"
            maxLength={10}
            defaultValue={old ? (old.draft.daily / 100).toFixed(2) : ""}
          />
        </label>
        <label>
          Days
          <input
            name="days"
            type="number"
            required
            min={1}
            max={90}
            defaultValue={old?.draft.days ?? 14}
          />
        </label>
      </div>
      <p className="hint">
        Numbers, prices, awards and guarantees need an approved fact in Brand
        Hub. Tracking values are added to the address for you.
      </p>
      <div className="row">
        <Button type="submit" disabled={busy}>
          Save preview
        </Button>
        {old && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              mark(false);
              done();
            }}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
