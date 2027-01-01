"use client";
import { useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  audiences,
  fillName,
  kinds,
  letter as shape,
  mostPeople,
  reason,
  start,
  type Audience,
  type Kind,
  type Letter,
} from "../../../../../packages/contracts/customer-mail";
import { onSubmit } from "../resource";
import type { Panel } from "./screen";
import css from "./customer-mail.module.css";
export const people = (n: number) => n + (n === 1 ? " person" : " people");
export type Draft = {
  id: string;
  revision: number;
  kind: Kind;
  saved: Letter | null;
};
const problems: Record<string, string> = {
  subject:
    "Write one line of up to 120 characters. Do not begin with “Re:” or “Fwd:”.",
  body: "Write at least a sentence. Only {name} can stand in braces.",
  label: "Write what the button does, in up to 40 characters.",
  url: "Write a full address that starts with https://.",
};
export function Editor({
  desk,
  draft,
  close,
  finish,
}: {
  desk: Panel;
  draft: Draft;
  close: () => void;
  finish: () => void;
}) {
  const { data } = desk;
  const first = draft.saved ?? start(draft.kind, data);
  const [subject, setSubject] = useState(first.subject),
    [body, setBody] = useState(first.body),
    [audience, aim] = useState<Audience>(
      draft.saved?.audience ?? (draft.kind === "back" ? "away" : "all"),
    ),
    [label, setLabel] = useState(draft.saved?.button?.label ?? ""),
    [url, setUrl] = useState(draft.saved?.button?.url ?? ""),
    [linked, link] = useState(!!draft.saved?.button),
    [wrong, warn] = useState<string[]>([]);
  // The server counts up with every save.
  const now = data.letters.find((l) => l.id === draft.id);
  const revision = now?.revision ?? draft.revision,
    saved = !!now && !desk.dirty;
  const reach = data.audiences[audience];
  const touch =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      desk.mark(true);
    };
  function collect() {
    const input = shape.safeParse({
      kind: draft.kind,
      audience,
      subject,
      body,
      button: linked ? { label, url: url.trim() } : null,
    });
    if (input.success) {
      warn([]);
      return input.data;
    }
    const list = [
      ...new Set(input.error.issues.map((i) => String(i.path.at(-1)))),
    ];
    warn(list);
    document.querySelector<HTMLElement>(`[name="${list[0]}"]`)?.focus();
  }
  const save = async (done: string) => {
    const letter = collect();
    return (
      letter &&
      (await desk.send(
        { action: "save", id: draft.id, revision, letter },
        done,
      ))
    );
  };
  // What goes out is always the saved text.
  const stored = async () => {
    if (saved && collect()) return revision;
    const next = await save("Draft saved.");
    return next?.letters.find((l) => l.id === draft.id)?.revision;
  };
  async function test() {
    const revision = await stored();
    if (revision)
      await desk.send(
        { action: "test", id: draft.id, revision },
        "A test is on its way to your own address.",
      );
  }
  async function send() {
    const revision = await stored();
    if (
      !revision ||
      !confirm(
        "Send this email to " +
          people(reach.ready) +
          "? You cannot take it back.",
      )
    )
      return;
    const sent = await desk.send(
      { action: "send", id: draft.id, revision, people: reach.ready },
      "The email goes out now.",
    );
    if (sent) finish();
  }
  const mark = (field: string) => ({
    "aria-invalid": wrong.includes(field),
    "aria-describedby": wrong.includes(field) ? "wrong-" + field : undefined,
  });
  const problem = (field: string) =>
    wrong.includes(field) && (
      <p role="alert" id={"wrong-" + field} className={css.issue}>
        {problems[field]}
      </p>
    );
  const example = data.people.find((p) => p.state === "agreed")?.name ?? "Dana";
  return (
    <>
      <button type="button" className={"link " + css.back} onClick={close}>
        <ArrowLeft size={15} aria-hidden /> All emails
      </button>
      <div className="cols halves">
        <form
          className="card stack"
          noValidate
          // The note goes as soon as somebody works on the field.
          onChange={(e) => {
            const { name } = e.target as unknown as HTMLInputElement;
            warn((list) => list.filter((f) => f !== name));
          }}
          onSubmit={onSubmit(() => void save("Draft saved."))}
        >
          <h2>{kinds[draft.kind]}</h2>
          <label>
            Who gets it
            <select
              value={audience}
              onChange={(e) => touch(aim)(e.target.value as Audience)}
            >
              {(Object.keys(audiences) as Audience[]).map((a) => (
                <option key={a} value={a}>
                  {audiences[a]} ({data.audiences[a].ready})
                </option>
              ))}
            </select>
          </label>
          {!!reach.resting && (
            <p className="hint">
              {people(reach.resting)} had an email from you in the last two
              weeks and {reach.resting === 1 ? "is" : "are"} left out.
            </p>
          )}
          <label>
            Subject
            <input
              name="subject"
              maxLength={120}
              value={subject}
              onChange={(e) => touch(setSubject)(e.target.value)}
              {...mark("subject")}
            />
          </label>
          {problem("subject")}
          <label>
            Text
            <textarea
              name="body"
              rows={11}
              maxLength={3000}
              value={body}
              onChange={(e) => touch(setBody)(e.target.value)}
              {...mark("body")}
            />
          </label>
          {problem("body") || (
            <p className="hint">{"{name}"} becomes the first name.</p>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={linked}
              onChange={(e) => touch(link)(e.target.checked)}
            />
            Add a button
          </label>
          {linked && (
            <div className="cols halves">
              <div className="stack tight">
                <label>
                  Text of the button
                  <input
                    name="label"
                    maxLength={40}
                    placeholder="Ask for a quote"
                    value={label}
                    onChange={(e) => touch(setLabel)(e.target.value)}
                    {...mark("label")}
                  />
                </label>
                {problem("label")}
              </div>
              <div className="stack tight">
                <label>
                  Opens
                  <input
                    name="url"
                    type="url"
                    maxLength={500}
                    placeholder="https://"
                    value={url}
                    onChange={(e) => touch(setUrl)(e.target.value)}
                    {...mark("url")}
                  />
                </label>
                {problem("url")}
              </div>
            </div>
          )}
          <div className="row">
            <Button
              type="button"
              disabled={
                desk.busy ||
                !reach.ready ||
                reach.ready > mostPeople ||
                data.sending === "off"
              }
              onClick={() => void send()}
            >
              <Send aria-hidden />
              Send to {people(reach.ready)}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={desk.busy}
              onClick={() => void test()}
            >
              Send me a test
            </Button>
            <Button
              type="submit"
              variant="outline"
              disabled={desk.busy || saved}
            >
              Save draft
            </Button>
          </div>
          {!reach.ready && (
            <p className="hint">
              Nobody in this group can get an email now. Choose another group,
              or mark customers who said yes.
            </p>
          )}
          {reach.ready > mostPeople && (
            <p className="hint">
              One email goes to {mostPeople} people at most. Choose a smaller
              group.
            </p>
          )}
        </form>
        <section aria-label="Preview" className={css.preview}>
          <p className="meta">
            From {data.setup!.name}, answers to {data.setup!.reply}
          </p>
          <h2>{fillName(subject, example) || "No subject yet"}</h2>
          <div className={css.sheet}>
            <b>{data.setup!.name}</b>
            <p className={css.words}>{fillName(body, example)}</p>
            {linked && label && <span className={css.button}>{label}</span>}
          </div>
          <div className={css.foot}>
            <p>
              {data.setup!.name}
              {"\n"}
              {data.setup!.address}
            </p>
            <p>
              {reason(data.setup!.name)}
              {"\n"}
              <u>Stop these emails</u>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
