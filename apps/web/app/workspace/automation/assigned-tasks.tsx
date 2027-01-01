"use client";
import { useState, useEffect } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import { request } from "../../request";
import { useWhen } from "../shell";
import {
  recipes,
  type Trigger,
} from "../../../../../packages/contracts/journeys";
type Item = {
  id: string;
  revision: number;
  trigger: Trigger;
  task: string;
  due: string;
};
export function AssignedTasks({
  wid,
  quiet = false,
}: {
  wid: string;
  quiet?: boolean;
}) {
  const path = "/v1/workspaces/" + wid + "/journeys/mine";
  const when = useWhen();
  const [rows, set] = useState<Item[]>([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [version, refresh] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    request<Item[]>(path, undefined, undefined, ctrl.signal)
      .then((items) => {
        if (!ctrl.signal.aborted) {
          set(items);
          fail("");
        }
      })
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [path, version]);
  async function finish(item: Item) {
    wait(true);
    fail("");
    try {
      set(
        await request<Item[]>(path, { id: item.id, revision: item.revision }),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (quiet && !rows.length && !error) return null;
  return (
    <details className="card">
      <summary>My workflow tasks · {rows.length}</summary>
      <div className="stack">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => refresh((x) => x + 1)}
        >
          Refresh tasks
        </Button>
        {error && <p role="alert">{error}</p>}
        {rows.map((r) => (
          <div className="stack" key={r.id}>
            <b>
              {recipes[r.trigger].title} · {when(r.due)}
            </b>
            <p style={{ overflowWrap: "anywhere" }}>{r.task}</p>
            <Button disabled={busy} onClick={() => void finish(r)}>
              Complete task
            </Button>
          </div>
        ))}
      </div>
    </details>
  );
}
