"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Megaphone } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  statement,
  type Position,
} from "../../../../../packages/contracts/positioning";
import { useShell } from "../shell";
import { Empty } from "../ui";
import { onSubmit, text } from "../resource";
import type { Panel } from "./screen";
import css from "./cmo.module.css";
type Words = Omit<Position, "proof">;
const questions: [keyof Words, string, string, number][] = [
  ["who", "Who do you serve?", "homeowners in Tampa", 120],
  ["need", "What do they want?", "want a clean driveway before a sale", 160],
  ["what", "What are you?", "a local driveway cleaning team", 120],
  ["instead", "What would they do without you?", "renting a machine", 120],
  [
    "difference",
    "What do they get only from you?",
    "the same two people do the whole job and protect the plants",
    200,
  ],
];
const blank: Words = {
  who: "",
  need: "",
  what: "",
  instead: "",
  difference: "",
};
export function Positioning(panel: Panel) {
  const { data, version } = panel;
  return <Form key={version + ":" + data.position.revision} {...panel} />;
}
function Form({ data, busy, send, mark, wid }: Panel) {
  const { current } = useShell();
  const { position: saved } = data;
  const [words, write] = useState<Words>(() => {
    if (!saved.content) return blank;
    const { proof, ...rest } = saved.content;
    void proof;
    return rest;
  });
  const [copied, tell] = useState(false);
  const ready = Object.values(words).every((v) => v.trim());
  const chosen = saved.content?.proof ?? [];
  return (
    <div className={css.split}>
      <form
        className="card stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit((f) => {
          const position = {
            ...(Object.fromEntries(
              questions.map(([key]) => [key, text(f, key)]),
            ) as Words),
            proof: f.getAll("proof").map(String),
          };
          void send(
            { action: "position", revision: saved.revision, position },
            "Positioning saved. The writing assistant uses it from now on.",
          );
        })}
      >
        <h2>Five questions</h2>
        <p>
          Answer the way you would on the phone. Each answer continues the
          sentence on this page.
        </p>
        {questions.map(([key, label, example, max]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              required
              maxLength={max}
              placeholder={"Example: " + example}
              value={words[key]}
              onChange={(e) => write({ ...words, [key]: e.target.value })}
            />
          </label>
        ))}
        <fieldset className="stack tight">
          <legend>What proves it? Choose up to three approved facts.</legend>
          {saved.facts.map((f) => (
            <label key={f.id} className="row flex-nowrap">
              <input
                type="checkbox"
                name="proof"
                value={f.id}
                defaultChecked={chosen.includes(f.id)}
              />
              <span>{f.value}</span>
            </label>
          ))}
          {!saved.facts.length && (
            <p className="hint">
              No offer or location is approved yet.{" "}
              <Link className="link" href={"/workspace/brand/" + wid}>
                Open the Brand Hub
              </Link>
            </p>
          )}
        </fieldset>
        <p className="hint">
          Numbers, prices, awards and guarantees need an approved fact that
          contains them.
        </p>
        <div>
          <Button type="submit" disabled={busy}>
            Save positioning
          </Button>
        </div>
      </form>
      <section className="stack" aria-labelledby="sentence-title">
        <h2 id="sentence-title">Your sentence</h2>
        {!ready ? (
          <Empty title="Not written yet" icon={Megaphone}>
            <p>It appears here while you answer.</p>
          </Empty>
        ) : (
          <div className="card stack">
            <blockquote className={css.quote}>
              {statement(words, current?.name ?? "")}
            </blockquote>
            {!!saved.proof.length && (
              <div>
                <h3>Proof</h3>
                <ul className="stack tight">
                  {saved.proof.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {!!saved.lost && (
              <p role="alert" className="banner warn">
                A chosen fact is no longer approved. Choose another one and
                save.
              </p>
            )}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(statement(words, current?.name ?? ""))
                    .then(
                      () => tell(true),
                      () => tell(false),
                    )
                }
              >
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? "Copied" : "Copy sentence"}
              </Button>
            </div>
          </div>
        )}
        <div className="card stack">
          <h2>Where it is used</h2>
          <ul className="stack tight">
            <li>
              The writing assistant chooses its angle from it and tells you when
              a draft does not say what sets you apart.
            </li>
            <li>Editors see it in the assistant. Only you can change it.</li>
            <li>Copy it into proposals, your website and your profiles.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
