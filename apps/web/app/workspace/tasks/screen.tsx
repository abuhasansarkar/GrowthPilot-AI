"use client";
import { useState } from "react";
import { Check, ListTodo, RotateCcw } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type { Task, TaskBoard } from "../../../../../packages/contracts/office";
import { day } from "../../../../../packages/contracts/planner";
import { AssignedTasks } from "../automation/assigned-tasks";
import { Empty, Loading, PageHead, Pill, readable } from "../ui";
import { useWhen } from "../shell";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
export function TaskScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Tasks">
      <Board wid={wid} />
    </InWorkspace>
  );
}
function Board({ wid }: { wid: string }) {
  const board = useResource<TaskBoard>("/v1/workspaces/" + wid + "/tasks");
  const { data, busy, send, mark, version } = board;
  const [who, filter] = useState("");
  const when = useWhen();
  const open = data?.open.filter((t) => !who || t.assignee === who) ?? [];
  const groups = data
    ? ([
        ["Overdue", open.filter((t) => t.due < data.today)],
        ["Today", open.filter((t) => t.due === data.today)],
        [
          "Next 7 days",
          open.filter((t) => t.due > data.today && t.due <= day(data.today, 7)),
        ],
        ["Later", open.filter((t) => t.due > day(data.today, 7))],
      ] as const)
    : [];
  return (
    <main className="page stack">
      <PageHead title="Tasks">
        {data?.owner
          ? "Work you agreed, with an owner and a date."
          : "Work assigned to you."}
      </PageHead>
      <Messages {...board} retry={() => void board.load()} />
      {!data && !board.error && <Loading />}
      {data && (
        <>
          <AssignedTasks wid={wid} quiet />
          {data.owner && (
            <form
              key={version}
              className="card stack"
              onChange={() => mark(true)}
              onSubmit={onSubmit(
                (f) =>
                  void send(
                    {
                      action: "create",
                      id: crypto.randomUUID(),
                      title: text(f, "title"),
                      note: text(f, "note"),
                      assignee: text(f, "assignee"),
                      due: text(f, "due"),
                    },
                    "Task assigned.",
                  ),
              )}
            >
              <h2>New task</h2>
              <div className="fields">
                <label>
                  What needs to happen?
                  <input name="title" required maxLength={160} />
                </label>
                <label>
                  Assigned to
                  <select name="assignee">
                    {data.team.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Finish by
                  <input
                    name="due"
                    type="date"
                    required
                    min={data.today}
                    defaultValue={day(data.today, 3)}
                  />
                </label>
              </div>
              <label>
                Details
                <textarea name="note" rows={2} maxLength={1000} />
              </label>
              <div>
                <Button type="submit" disabled={busy}>
                  Assign task
                </Button>
              </div>
            </form>
          )}
          {data.owner && data.team.length > 1 && (
            <label className="max-w-xs">
              Show tasks for
              <select value={who} onChange={(e) => filter(e.target.value)}>
                <option value="">Everyone</option>
                {data.team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!open.length && (
            <Empty title="No open task" icon={ListTodo}>
              <p>Accepted recommendations and new tasks appear here.</p>
            </Empty>
          )}
          {groups.map(
            ([title, items]) =>
              !!items.length && (
                <section key={title} className="card stack">
                  <h2>
                    {title}{" "}
                    <Pill tone={title === "Overdue" ? "bad" : "plain"}>
                      {items.length}
                    </Pill>
                  </h2>
                  <ul className="divided">
                    {items.map((t) => (
                      <Item key={t.id} t={t} board={{ ...board, data }} />
                    ))}
                  </ul>
                </section>
              ),
          )}
          {!!data.done.length && (
            <details className="more card">
              <summary>Finished · {data.done.length}</summary>
              <ul className="divided">
                {data.done.map((t) => (
                  <li key={t.id} className="row between">
                    <span>
                      {t.title}
                      <small className="meta block">
                        Finished {when(t.done!)}
                      </small>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={"Reopen " + t.title}
                      onClick={() =>
                        void send(
                          { action: "reopen", id: t.id, revision: t.revision },
                          "Task reopened.",
                        )
                      }
                    >
                      <RotateCcw aria-hidden /> Reopen
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
function Item({
  t,
  board,
}: {
  t: Task;
  board: Resource<TaskBoard> & { data: TaskBoard };
}) {
  const { data, busy, send, mark } = board;
  const [moving, move] = useState(false);
  const person = data.team.find((m) => m.id === t.assignee);
  return (
    <li className="stack tight">
      <div className="row between">
        <span>
          <b>{t.title}</b>
          <small className="meta block">
            Due {readable(t.due)}
            {data.owner && " · " + (person?.label ?? "Former member")}
            {t.decided && " · From the CMO desk"}
          </small>
        </span>
        <span className="row">
          <Button
            size="sm"
            disabled={busy}
            aria-label={"Done: " + t.title}
            onClick={() =>
              void send(
                { action: "finish", id: t.id, revision: t.revision },
                "Task finished.",
              )
            }
          >
            <Check aria-hidden /> Done
          </Button>
          {data.owner && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-expanded={moving}
              aria-label={"Change " + t.title}
              onClick={() => move(!moving)}
            >
              Change
            </Button>
          )}
        </span>
      </div>
      {t.note && <p>{t.note}</p>}
      {moving && (
        <form
          className="fields inset"
          onChange={() => mark(true)}
          onSubmit={onSubmit(
            (f) =>
              void send(
                {
                  action: "move",
                  id: t.id,
                  revision: t.revision,
                  due: text(f, "due"),
                  assignee: text(f, "assignee"),
                },
                "Task updated.",
              ).then((saved) => saved && move(false)),
          )}
        >
          <label>
            Assigned to
            <select name="assignee" defaultValue={person?.id}>
              {data.team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Finish by
            <input
              name="due"
              type="date"
              required
              min={data.today}
              defaultValue={t.due < data.today ? data.today : t.due}
            />
          </label>
          <Button type="submit" disabled={busy}>
            Save change
          </Button>
        </form>
      )}
    </li>
  );
}
