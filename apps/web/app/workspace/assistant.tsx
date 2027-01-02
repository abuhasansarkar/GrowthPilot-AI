"use client";
import { channelName } from "../../../../packages/contracts/website";
import { useState } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import type { Assist, Result } from "../../../../packages/contracts/engine";
import type { Item } from "../../../../packages/contracts/studio";
import { request } from "../request";
import styles from "./assistant.module.css";

type Options = {
  endpoint: string;
  revision: number;
  paid: boolean;
  onApply: (result: Result["result"]) => void;
  drafts?: { items: Item[]; slot: number; version: number };
};
export function Assistant({
  endpoint,
  revision,
  paid,
  drafts,
  onApply,
}: Options) {
  const [focus, setFocus] = useState<Assist["focus"]>("educate");
  const [optimize, auto] = useState(false);
  const [from, setFrom] = useState(drafts?.slot ?? 0);
  const [busy, setBusy] = useState(false);
  const [answer, show] = useState<Result>();
  const [error, fail] = useState("");
  const [message, write] = useState("");
  const [turns, remember] = useState<NonNullable<Assist["turns"]>>([]);
  function reset() {
    write("");
    remember([]);
    show(undefined);
    fail("");
  }
  const target = drafts?.items[drafts.slot];
  async function preview(mode: Assist["mode"]) {
    setBusy(true);
    fail("");
    const prior = answer?.result;
    const previous = prior
      ? (prior.kind === "strategy" ? prior.goals : prior.paragraphs)
          .join("\n")
          .slice(0, 750)
      : "";
    const next = message.trim()
      ? [...turns, { request: message.trim(), previous }]
      : turns;
    const task: Assist["task"] = drafts
      ? { kind: "copy", slot: drafts.slot, version: drafts.version, from }
      : { kind: "strategy" };
    try {
      show(
        await request<Result>(endpoint, {
          mode,
          focus,
          task,
          optimize,
          turns: next,
          revision,
        } satisfies Assist),
      );
      remember(next);
      write("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const result = answer?.result;
  return (
    <details className={styles.assist} data-assistant="">
      <summary>
        <span className={styles.mark}>
          <Sparkles size={19} aria-hidden />
        </span>
        <span>
          <strong>{target ? "Writing assistant" : "Strategy assistant"}</strong>
          <small>
            {target
              ? "Adapt a saved draft for " + channelName(target.channel)
              : "Explore a new direction for your four weeks"}
          </small>
        </span>
        <ChevronDown size={17} aria-hidden />
      </summary>
      <div className={styles.body}>
        <div className={styles.choices}>
          <label>
            Campaign focus
            <select
              disabled={busy}
              value={focus}
              onChange={(e) => {
                setFocus(e.target.value as Assist["focus"]);
                reset();
              }}
            >
              <option value="educate">Explain the service</option>
              <option value="compare">Help buyers compare</option>
              <option value="enquiries">Encourage quote requests</option>
            </select>
          </label>
          {drafts && (
            <label>
              Use text from
              <select
                disabled={busy}
                value={from}
                onChange={(e) => {
                  setFrom(Number(e.target.value));
                  reset();
                }}
              >
                {drafts.items.map((it, i) => (
                  <option key={i} value={i}>
                    {i === drafts.slot
                      ? "Current draft"
                      : channelName(it.channel) + " · " + it.date}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label className="row">
          <input
            type="checkbox"
            checked={optimize}
            disabled={busy}
            onChange={(e) => {
              auto(e.target.checked);
              reset();
            }}
          />
          Adapt focus to tracked results
        </label>
        {turns.length > 0 && (
          <div className={styles.thread}>
            <div className="row between">
              <strong>Current conversation</strong>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={reset}
              >
                Start over
              </Button>
            </div>
            {turns.map((t, i) => (
              <details key={i}>
                <summary>{t.request}</summary>
                <p className={styles.note}>
                  {t.previous || "Started from saved campaign"}
                </p>
              </details>
            ))}
          </div>
        )}
        {turns.length < 3 ? (
          <label>
            {answer ? "Refine this suggestion" : "Editing request (optional)"}
            <textarea
              rows={2}
              maxLength={320}
              placeholder="Try “make it shorter” or “help buyers compare”"
              disabled={busy}
              value={message}
              onChange={(e) => {
                write(e.target.value);
                fail("");
              }}
            />
          </label>
        ) : (
          <p className={styles.note}>
            Three edits complete. Apply your suggestion or start over.
          </p>
        )}
        <p className={styles.note}>
          {paid
            ? "Local preview is free. The paid option sends your brief, approved brand guidance, edits, earlier excerpts and selected text to OpenAI. It reserves two US cents from your daily budget."
            : "Local templates support shorter, more detail, compare, explain and quote. Paid AI is off."}
        </p>
        <div className="row">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => preview("local")}
          >
            Preview locally <ArrowRight size={15} aria-hidden />
          </Button>
          {paid && (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => preview("model")}
            >
              <Sparkles size={15} aria-hidden /> Generate with OpenAI (paid)
            </Button>
          )}
        </div>
        {busy && <p role="status">Preparing a suggestion…</p>}
        {error && (
          <p className="banner bad" role="alert">
            {error}
          </p>
        )}
        {answer && result && (
          <div aria-live="polite" className={styles.result}>
            <div className={styles.meta}>
              <Sparkles aria-hidden size={14} />
              {answer.mode === "local" ? "Local preview" : "AI suggestion"}
              {answer.cached ? " · Reused result" : ""}
            </div>
            {result.kind === "strategy" ? (
              <>
                <p>{result.rationale}</p>
                <ol>
                  {result.goals.map((goal, i) => (
                    <li key={i}>
                      <span>Week {i + 1}</span>
                      {goal}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <h2>{result.title}</h2>
                {result.paragraphs.map((p, i) => (
                  <p key={i} className="whitespace-pre-wrap">
                    {p}
                  </p>
                ))}
                <details>
                  <summary>Search and excerpt preview</summary>
                  <p>{result.description}</p>
                  <p>{result.excerpt}</p>
                  {result.outline.map((h, i) => (
                    <p key={i}>{h}</p>
                  ))}
                </details>
              </>
            )}
            <div className={styles.insight}>
              <ChartNoAxesCombined aria-hidden size={18} />
              <div>
                {optimize && (
                  <>
                    <strong>Starting focus · {answer.experiment.focus}</strong>
                    <p>{answer.experiment.reason}</p>
                  </>
                )}
                <p>{answer.measurement}</p>
              </div>
            </div>
            <details className={styles.thread}>
              <summary>Editorial checks · {answer.quality.summary}</summary>
              <p className={styles.note}>
                Rule-based review. Verify facts and tone before applying.
              </p>
              {answer.quality.warnings.length ? (
                answer.quality.warnings.map((w) => <p key={w}>{w}</p>)
              ) : (
                <p>No writing flags found.</p>
              )}
            </details>
            <details className={styles.thread}>
              <summary>Business memory</summary>
              <p className={styles.note}>
                Service · {answer.memory.service}
                <br />
                Source · {answer.source}
                <br />
                Campaign audience · {answer.memory.audience}
              </p>
              <p className={styles.note}>
                Brand audience ·{" "}
                {answer.memory.brandAudience || "No approved audience"}
                <br />
                Location · {answer.memory.location || "No approved location"}
                <br />
                Positioning · {answer.memory.position || "Not written yet"}
                <br />
                Brand voice · {answer.voice}
                <br />
                Restricted phrases · {answer.memory.rules}
              </p>
              <a
                href={"/workspace/brand/" + endpoint.split("/")[3]}
                className="underline"
              >
                Review in Brand Hub
              </a>
            </details>
            <p className={styles.note}>
              {target
                ? "Check every claim. Applying creates a new draft version and keeps your artwork and links."
                : "Locked goals and dates stay in place. Apply, then choose Save edits to keep the new goals."}
            </p>
            <div className="row">
              <Button
                type="button"
                size="sm"
                disabled={busy || !!message.trim()}
                onClick={() => {
                  reset();
                  onApply(result);
                }}
              >
                <Check size={16} aria-hidden />
                {target ? "Apply to this draft" : "Apply weekly goals"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={reset}
              >
                Dismiss suggestion
              </Button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
