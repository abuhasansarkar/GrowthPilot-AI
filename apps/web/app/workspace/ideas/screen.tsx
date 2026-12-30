"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Compass, Lightbulb, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  splitTags,
  stageNames,
  stages,
  type Idea,
  type IdeaCommand,
  type Stage,
} from "../../../../../packages/contracts/tools";
import { request } from "../../request";
import { useGuard, useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill } from "../ui";
const blank = { title: "", note: "", tags: "" };
const hints: Record<Stage, string> = {
  new: "Nothing here yet. Add an idea when it comes up.",
  planned: "An idea moves here once a plan is built from it.",
  done: "Move an idea here when its posts are out.",
};
export function IdeasScreen({ wid, first }: { wid: string; first?: string }) {
  const root = "/v1/workspaces/" + wid + "/ideas",
    router = useRouter(),
    when = useWhen();
  const [ideas, setIdeas] = useState<Idea[]>(),
    [editing, edit] = useState<Idea | "new">(),
    [form, setForm] = useState(blank),
    [query, search] = useState(""),
    [tag, setTag] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const start =
    editing && editing !== "new"
      ? {
          title: editing.title,
          note: editing.note,
          tags: editing.tags.join(", "),
        }
      : blank;
  useGuard(
    !busy && !!editing && JSON.stringify(form) !== JSON.stringify(start),
    "Your idea is not saved. Leave without it?",
  );
  const refresh = useCallback(
    async () => setIdeas(await request<Idea[]>(root)),
    [root],
  );
  useEffect(() => {
    refresh()
      .then(() => {
        // A search result opens its own card.
        if (first)
          document
            .getElementById("idea-" + first)
            ?.scrollIntoView({ block: "center" });
      })
      .catch((e) => notify(e.message));
  }, [refresh, first]);
  async function send(body: IdeaCommand, done: string) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(root, body);
      await refresh();
      inform(done);
      return true;
    } catch (e) {
      notify((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  function open(idea: Idea | "new") {
    edit(idea);
    setForm(
      idea === "new"
        ? blank
        : { title: idea.title, note: idea.note, tags: idea.tags.join(", ") },
    );
  }
  async function save() {
    const fields = { ...form, tags: splitTags(form.tags) };
    const done = await send(
      editing && editing !== "new"
        ? {
            action: "edit",
            id: editing.id,
            revision: editing.revision,
            ...fields,
          }
        : { action: "create", ...fields },
      "Idea saved.",
    );
    if (done) edit(undefined);
  }
  const words = query.trim().toLowerCase();
  const tags = [...new Set((ideas ?? []).flatMap((i) => i.tags))].sort();
  const shown = (ideas ?? []).filter(
    (i) =>
      (!tag || i.tags.includes(tag)) &&
      (!words || (i.title + " " + i.note).toLowerCase().includes(words)),
  );
  return (
    <main className="page">
      <PageHead
        title="Ideas"
        actions={
          !editing && (
            <Button disabled={!ideas} onClick={() => open("new")}>
              <Plus aria-hidden />
              Add idea
            </Button>
          )
        }
      >
        Keep topics for later, tag them, and turn one into a four-week plan when
        you are ready.
      </PageHead>
      {message && (
        <p role="alert" className="banner bad pinned">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      {editing && (
        <form
          method="post"
          className="card stack mb-5 max-w-2xl"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h2>
            <Lightbulb aria-hidden />
            {editing === "new" ? "New idea" : "Edit idea"}
          </h2>
          <label>
            Idea
            <input
              autoFocus
              required
              maxLength={160}
              placeholder="Before and after photos of a driveway"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label>
            Notes
            <textarea
              rows={3}
              maxLength={2000}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </label>
          <label>
            Tags (up to 8, separated by commas)
            <input
              value={form.tags}
              maxLength={220}
              placeholder="driveway, spring"
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
            />
          </label>
          <div className="row">
            <Button disabled={busy}>Save idea</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => edit(undefined)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {!ideas ? (
        !message && <Loading rows={2} />
      ) : !ideas.length ? (
        !editing && (
          <Empty icon={Lightbulb} title="No ideas saved yet">
            <p>
              Add one yourself, or save a search topic from the SEO report in
              Brand Hub.
            </p>
          </Empty>
        )
      ) : (
        <>
          {ideas.length > 1 && (
            <div className="filters wide">
              <input
                type="search"
                aria-label="Search ideas"
                placeholder="Search ideas"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {!!tags.length && (
                <select
                  aria-label="Filter by tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                >
                  <option value="">All tags</option>
                  {tags.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
              {(words || tag) && (
                <button
                  className="link text-sm"
                  onClick={() => {
                    search("");
                    setTag("");
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
          <fieldset disabled={busy} className="board">
            {stages.map((stage) => {
              const cards = shown.filter((i) => i.stage === stage);
              return (
                <section key={stage} aria-label={stageNames[stage]}>
                  <h2>
                    {stageNames[stage]} <span>{cards.length}</span>
                  </h2>
                  {cards.map((i) => (
                    <article
                      key={i.id}
                      id={"idea-" + i.id}
                      className={
                        "card stack tight" +
                        (i.id === first ? " outline-2 outline-primary" : "")
                      }
                    >
                      <h3>{i.title}</h3>
                      {i.note && (
                        <p className="line-clamp-4 whitespace-pre-line">
                          {i.note}
                        </p>
                      )}
                      {!!i.tags.length && (
                        <div className="row">
                          {i.tags.map((t) => (
                            <Pill key={t}>{t}</Pill>
                          ))}
                        </div>
                      )}
                      <small className="meta break-words">
                        {i.source
                          ? "From " + new URL(i.source).pathname
                          : "By " + i.by}
                        , {when(i.updated_at)}
                      </small>
                      {stage === "new" && (
                        <Button
                          size="sm"
                          className="justify-self-start"
                          onClick={() =>
                            router.push(
                              "/workspace/plan/" + wid + "?idea=" + i.id,
                            )
                          }
                        >
                          <Compass aria-hidden />
                          Plan from this
                        </Button>
                      )}
                      <div className="row flex-nowrap!">
                        <select
                          className="min-h-9! py-1! text-sm!"
                          aria-label={"Stage of " + i.title}
                          value={stage}
                          onChange={(e) =>
                            send(
                              {
                                action: "move",
                                id: i.id,
                                revision: i.revision,
                                stage: e.target.value as Stage,
                              },
                              "Moved to " +
                                stageNames[e.target.value as Stage] +
                                ".",
                            )
                          }
                        >
                          {stages.map((s) => (
                            <option key={s} value={s}>
                              {stageNames[s]}
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={"Edit " + i.title}
                          onClick={() => {
                            open(i);
                            scrollTo({ top: 0 });
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={"Delete " + i.title}
                          onClick={() => {
                            if (confirm("Delete this idea? This is permanent."))
                              void send(
                                {
                                  action: "delete",
                                  id: i.id,
                                  revision: i.revision,
                                },
                                "Idea deleted.",
                              ).then((ok) => {
                                if (
                                  ok &&
                                  editing !== "new" &&
                                  editing?.id === i.id
                                )
                                  edit(undefined);
                              });
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </article>
                  ))}
                  {!cards.length && (
                    <p>{words || tag ? "No match." : hints[stage]}</p>
                  )}
                </section>
              );
            })}
          </fieldset>
        </>
      )}
    </main>
  );
}
