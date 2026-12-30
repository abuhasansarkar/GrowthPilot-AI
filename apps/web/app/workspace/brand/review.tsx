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
import { useWhen } from "../shell";
import { Empty, Pill } from "../ui";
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
    <section className="card stack">
      <h2>
        <NotebookTabs aria-hidden />
        Brand facts
      </h2>
      <p>
        {owner
          ? "Confirm each suggestion before content can use it. Lock a fact to keep it through every scan."
          : "The owner confirms each suggestion before content can use it."}
      </p>
      <div className="segments justify-self-start">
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
        <div className="fields">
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
          {(query || filter !== "all" || sort !== "latest") && (
            <Button
              variant="ghost"
              className="justify-self-start"
              onClick={() => {
                setQuery("");
                setFilter("all");
                setSort("latest");
                setLimit(10);
              }}
            >
              Reset
            </Button>
          )}
        </div>
      )}
      {!visible.length && (
        <Empty
          icon={ShieldCheck}
          title={
            facts.length
              ? "No matching facts"
              : "Your brand profile starts here"
          }
        >
          <p>
            {facts.length
              ? "Try another filter."
              : "Scan a verified site or add a manual source. Each suggestion will include its origin and date."}
          </p>
        </Empty>
      )}
      <div className="divided">
        {visible.slice(0, limit).map((f) => (
          <Row
            key={f.id + "-" + f.revision}
            fact={f}
            owner={owner}
            busy={busy}
            mutate={mutate}
          />
        ))}
      </div>
      {visible.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + 10)}>
          Show more
        </Button>
      )}
    </section>
  );
}
function Row({ fact: f, owner, busy, mutate }: Props & { fact: Fact }) {
  const when = useWhen();
  const [editing, setEditing] = useState(false);
  const change = (action: string, value?: string) =>
    mutate("/facts/" + f.id, { action, value }, f.revision);
  return (
    <article aria-label={fieldNames[f.field] + " · " + f.value}>
      <div className="row between items-start!">
        <div className="min-w-0 flex-1 basis-60">
          <span className="meta">{fieldNames[f.field]}</span>
          {!editing && <h3 className="text-base!">{f.value}</h3>}
        </div>
        <Pill
          tone={
            f.locked
              ? "info"
              : f.state === "pending"
                ? "warn"
                : f.state === "approved"
                  ? "good"
                  : "plain"
          }
        >
          {f.locked
            ? "Locked"
            : f.state === "pending"
              ? "Needs review"
              : f.state === "approved"
                ? "Approved"
                : "Rejected"}
        </Pill>
      </div>
      {editing && (
        <form
          method="post"
          className="stack tight my-3"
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
      )}
      <small className="meta wrap-anywhere">
        From {f.pages.url}, {when(f.pages.created_at)}
      </small>
      {f.edited && <p className="hint">Edited from “{f.original}”</p>}
      {owner && !editing && (
        <div className="row mt-2.5">
          {f.locked ? (
            <Button
              size="sm"
              disabled={busy}
              variant="outline"
              onClick={() => change("unlock")}
            >
              <Unlock aria-hidden />
              Unlock
            </Button>
          ) : f.state === "rejected" ? (
            <Button
              size="sm"
              disabled={busy}
              variant="outline"
              onClick={() => change("restore")}
            >
              Restore for review
            </Button>
          ) : (
            <>
              {f.state === "pending" ? (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => change("approve")}
                >
                  <Check aria-hidden />
                  Confirm
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => change("lock")}
                >
                  <LockKeyhole aria-hidden />
                  Lock
                </Button>
              )}
              <Button
                size="sm"
                disabled={busy}
                variant="outline"
                onClick={() => setEditing(true)}
              >
                <PenLine aria-hidden />
                Edit
              </Button>
              <Button
                size="sm"
                disabled={busy}
                variant="danger"
                onClick={() => change("reject")}
              >
                <X aria-hidden />
                Reject
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
