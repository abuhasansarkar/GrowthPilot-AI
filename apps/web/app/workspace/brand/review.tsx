import { useState } from "react";
import {
  Check,
  LockKeyhole,
  NotebookTabs,
  PenLine,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { fieldNames, type Hub } from "../../../../../packages/contracts/hub";
import type { Mutate } from "./screen";
type Fact = Hub["facts"][number];
type Props = { owner: boolean; busy: boolean; mutate: Mutate };
export function Review({
  facts,
  owner,
  busy,
  mutate,
}: Props & { facts: Fact[] }) {
  const [filter, setFilter] = useState("all"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("latest"),
    [limit, setLimit] = useState(10);
  const visible = facts.filter(
    (f) =>
      (filter === "all" ||
        (filter === "locked" ? f.locked : f.state === filter)) &&
      [f.value, fieldNames[f.field], f.pages.url]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (sort === "field") visible.sort((a, b) => a.field.localeCompare(b.field));
  return (
    <section className="panel review">
      <h2>
        <NotebookTabs />
        Brand facts
      </h2>
      <p>
        Suggestions stay unapproved until the owner confirms them. Locked facts
        survive every scan.
      </p>
      <div className="tabs">
        {Object.entries({
          all: "All",
          pending: "Review",
          approved: "Approved",
          locked: "Locked",
          rejected: "Rejected",
        }).map(([key, name]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => {
              setLimit(10);
              setFilter(key);
            }}
          >
            {name}{" "}
            <span>
              {
                facts.filter(
                  (f) =>
                    key === "all" ||
                    (key === "locked" ? f.locked : f.state === key),
                ).length
              }
            </span>
          </button>
        ))}
      </div>
      {facts.length > 0 && (
        <div className="tools">
          <label>
            Search facts
            <input
              type="search"
              placeholder="Value, type or source"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label>
            Sort
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="latest">Newest</option>
              <option value="field">Type</option>
            </select>
          </label>
          <button
            className="link"
            onClick={() => {
              setQuery("");
              setFilter("all");
              setSort("latest");
              setLimit(10);
            }}
          >
            Reset
          </button>
        </div>
      )}
      {!visible.length && (
        <div className="empty">
          <ShieldCheck size={38} />
          <h3>
            {facts.length
              ? "No matching facts"
              : "Your brand profile starts here"}
          </h3>
          <p>
            {facts.length
              ? "Try another filter."
              : "Scan a verified site or add a manual source. Each suggestion will include its origin and date."}
          </p>
        </div>
      )}
      {visible.slice(0, limit).map((f) => (
        <Row
          key={f.id + "-" + f.revision}
          fact={f}
          owner={owner}
          busy={busy}
          mutate={mutate}
        />
      ))}
      {visible.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + 10)}>
          Show more
        </Button>
      )}
    </section>
  );
}
function Row({ fact: f, owner, busy, mutate }: Props & { fact: Fact }) {
  const [editing, setEditing] = useState(false);
  const change = (action: string, value?: string) =>
    mutate("/facts/" + f.id, { action, value }, f.revision);
  return (
    <article aria-label={fieldNames[f.field] + " · " + f.value}>
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <span className="kicker">{fieldNames[f.field]}</span>
        <span className={"pill " + f.state}>
          {f.locked && <LockKeyhole size={13} />}
          {f.locked
            ? "Locked"
            : f.state === "pending"
              ? "Needs review"
              : f.state === "approved"
                ? "Approved"
                : "Rejected"}
        </span>
      </div>
      {editing ? (
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            void change(
              "edit",
              String(new FormData(e.currentTarget).get("value")),
            );
          }}
        >
          <label>
            Edit value
            <input
              name="value"
              autoFocus
              defaultValue={f.value}
              maxLength={300}
              required
            />
          </label>
          <div className="flex gap-2">
            <Button disabled={busy}>Save edit</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <h3>{f.value}</h3>
      )}
      <small>
        {f.pages.url} · {new Date(f.pages.created_at).toLocaleString()}
      </small>
      {f.edited && <p>Edited from “{f.original}”</p>}
      {owner && !editing && (
        <div className="actions">
          {f.locked ? (
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => change("unlock")}
            >
              <Unlock size={14} />
              Unlock
            </Button>
          ) : f.state === "rejected" ? (
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => change("restore")}
            >
              Restore for review
            </Button>
          ) : (
            <>
              {f.state === "pending" ? (
                <Button disabled={busy} onClick={() => change("approve")}>
                  <Check size={15} />
                  Confirm
                </Button>
              ) : (
                <Button disabled={busy} onClick={() => change("lock")}>
                  <LockKeyhole size={14} />
                  Lock
                </Button>
              )}
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => setEditing(true)}
              >
                <PenLine size={14} />
                Edit
              </Button>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => change("reject")}
              >
                <X size={15} />
                Reject
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
