import { useState } from "react";
import { GitBranch, CircleCheck, PauseCircle } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  RuleConditions,
  ConditionCheck,
  AutomationData,
  AutomationCommand,
} from "../../../../../packages/contracts/agency";
import { request } from "../../request";

export function readConditions(form: FormData): RuleConditions {
  return {
    reviewLimit: form.get("reviewLimit")
      ? Number(form.get("reviewLimit"))
      : null,
    waitForChanges: form.has("waitForChanges"),
    respectPause: form.has("respectPause"),
  };
}
export function Conditions({ saved }: { saved?: RuleConditions }) {
  return (
    <fieldset className="gp-conditions stack">
      <legend>
        <GitBranch size={17} aria-hidden />
        Skip this run if
      </legend>
      <label>
        Pending reviews reach
        <input
          type="number"
          min="1"
          max="100"
          name="reviewLimit"
          placeholder="No threshold"
          defaultValue={saved?.reviewLimit ?? ""}
        />
      </label>
      <p className="hint">
        Counts all posts waiting for this reviewer in this workspace. Leave
        blank to ignore.
      </p>
      <label className="gp-check">
        <input
          type="checkbox"
          name="waitForChanges"
          defaultChecked={saved?.waitForChanges}
        />
        This campaign needs changes
      </label>
      <label className="gp-check">
        <input
          type="checkbox"
          name="respectPause"
          defaultChecked={saved?.respectPause}
        />
        Workspace publishing is paused
      </label>
      <p className="hint">
        Any match skips the whole run, including manual runs. The next weekly
        run checks again.
      </p>
    </fieldset>
  );
}
export function Decision({ result }: { result: ConditionCheck }) {
  const blocked = result.reasons.length > 0;
  if (
    result.pending === null &&
    result.changes === null &&
    result.paused === null
  )
    return <p>No skip conditions enabled.</p>;
  return (
    <div className="gp-decision" data-blocked={blocked}>
      <strong>
        {blocked ? (
          <PauseCircle size={18} aria-hidden />
        ) : (
          <CircleCheck size={18} aria-hidden />
        )}
        {blocked ? "Would skip this run" : "Conditions clear"}
      </strong>
      {result.reasons.map((reason) => (
        <p key={reason}>{reason}</p>
      ))}
      {result.pending !== null && <p>Pending reviews · {result.pending}</p>}
      {result.changes !== null && (
        <p>Posts needing changes · {result.changes}</p>
      )}
      {result.paused !== null && (
        <p>Publishing · {result.paused ? "Paused" : "Active"}</p>
      )}
    </div>
  );
}
type Rule = AutomationData["rules"][number];
export function RuleEditor({
  rule,
  root,
  save,
}: {
  rule: Rule;
  root: string;
  save: (command: AutomationCommand, message: string) => Promise<void>;
}) {
  const [check, set] = useState<ConditionCheck>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const c = rule.conditions;
  const summary = [
    c.reviewLimit !== null && c.reviewLimit + " pending reviews",
    c.waitForChanges && "Changes requested",
    c.respectPause && "Publishing paused",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <details className="more gp-rule-editor">
      <summary>Skip conditions · {summary || "None"}</summary>
      <form
        method="post"
        className="stack"
        onChange={() => {
          set(undefined);
          fail("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const payload = {
            id: rule.id,
            revision: rule.revision,
            conditions: readConditions(new FormData(e.currentTarget)),
          };
          const submit = (e.nativeEvent as SubmitEvent).submitter;
          set(undefined);
          fail("");
          wait(true);
          try {
            if (submit?.getAttribute("value") === "save")
              await save(
                { action: "rule_conditions", ...payload },
                "Conditions saved.",
              );
            else
              set(
                await request<ConditionCheck>(root, {
                  action: "rule_check",
                  ...payload,
                }),
              );
          } catch (err) {
            fail((err as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={busy} className="stack">
          <Conditions saved={rule.conditions} />
          <div className="row">
            <Button variant="outline" type="submit" value="check">
              Check conditions
            </Button>
            <Button type="submit" value="save">
              Save conditions
            </Button>
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        <div aria-live="polite">
          {check && (
            <>
              <Decision result={check} />
              <p className="hint">
                Current conditions only. Schedule, rule status and monthly
                limits still apply.
              </p>
            </>
          )}
        </div>
      </form>
    </details>
  );
}
