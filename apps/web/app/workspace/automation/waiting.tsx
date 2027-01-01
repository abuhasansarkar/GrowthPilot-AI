"use client";
import { useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import type { AutomationData } from "../../../../../packages/contracts/agency";
import {
  rulesProblem,
  type WaitingRules,
} from "../../../../../packages/contracts/waiting";
const days = (n: number) => n + (n === 1 ? " day" : " days");
// What happens when nobody decides about a post.
export function Waiting({
  data,
  save,
}: {
  data: AutomationData;
  save: (rules: WaitingRules) => void;
}) {
  const [rules, change] = useState(data.waiting);
  const problem = rulesProblem(rules);
  const changed = JSON.stringify(rules) !== JSON.stringify(data.waiting);
  return (
    <section className="card stack">
      <div>
        <h2>When nobody decides</h2>
        <p>
          Posts with an open comment do not count. They wait for you, not for
          the reviewer.
        </p>
      </div>
      <label>
        Remind the reviewer after
        <select
          value={rules.remind ?? ""}
          onChange={(e) =>
            change({ ...rules, remind: Number(e.target.value) || null })
          }
        >
          {[1, 2, 3, 5, 7].map((n) => (
            <option key={n} value={n}>
              {days(n)}
            </option>
          ))}
          <option value="">No reminder</option>
        </select>
      </label>
      <label>
        Second approver
        <select
          value={rules.backup ?? ""}
          onChange={(e) => change({ ...rules, backup: e.target.value || null })}
        >
          <option value="">Nobody</option>
          {data.reviewers.map((r) => (
            <option key={r.id} value={r.id}>
              {r.email}
              {r.role === "owner" ? " (owner)" : ""}
            </option>
          ))}
        </select>
      </label>
      {rules.backup && (
        <label>
          Takes over after
          <select
            value={rules.handover}
            aria-invalid={!!problem}
            onChange={(e) =>
              change({ ...rules, handover: Number(e.target.value) })
            }
          >
            {[2, 3, 4, 5, 7, 10, 14].map((n) => (
              <option key={n} value={n}>
                {days(n)}
              </option>
            ))}
          </select>
        </label>
      )}
      {problem ? (
        <p role="alert" className="banner warn">
          {problem}
        </p>
      ) : (
        <p className="hint">
          {rules.backup
            ? "The post moves to the second approver, and both steps stay in its history."
            : rules.remind
              ? "After " + days(2 * rules.remind) + " you hear about it too."
              : "Posts wait until somebody looks."}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={!changed || !!problem}
        onClick={() => save(rules)}
      >
        Save
      </Button>
    </section>
  );
}
