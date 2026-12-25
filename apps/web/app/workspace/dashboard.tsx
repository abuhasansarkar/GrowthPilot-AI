"use client";
import { useEffect, useState, useRef } from "react";
import {
  Navigation,
  Plus,
  Users,
  Building2,
  LogOut,
  LockKeyhole,
} from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import type {
  Summary,
  Detail,
  Change,
} from "../../../../packages/contracts/access";
import { request } from "../request";
import { Security } from "./security";
import { Team } from "./team";
import { Notices } from "./notices";
const path = "/v1/workspaces";
type User = { id: string; email: string; mfa: boolean; google: boolean };
export function Dashboard({ user }: { user: User }) {
  const [ready, setReady] = useState(false);
  const [list, setList] = useState<Summary[]>([]),
    [current, setCurrent] = useState<Detail>(),
    [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(""),
    [error, setError] = useState(""),
    [info, setInfo] = useState(""),
    [busy, setBusy] = useState(true);
  const storage = "workspace:" + user.id;
  const version = useRef(0);
  async function refresh(selected?: string) {
    const epoch = ++version.current;
    setBusy(true);
    setError("");
    setCurrent(undefined);
    try {
      const rows = await request<Summary[]>(path);
      if (epoch !== version.current) return;
      setList(rows);
      const pick = selected || localStorage.getItem(storage);
      const id = rows.find((row) => row.id === pick)?.id ?? rows[0]?.id;
      if (id) {
        const data = await request<Detail>(path + "/" + id);
        if (epoch !== version.current) return;
        localStorage.setItem(storage, id);
        setCurrent(data);
      }
    } catch (e) {
      setList([]);
      setError((e as Error).message);
    } finally {
      if (epoch === version.current) setBusy(false);
    }
  }
  useEffect(() => {
    setReady(true);
    setPending(sessionStorage.getItem("invitation") || "");
    void refresh();
    const check = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  function clearInvite() {
    sessionStorage.removeItem("invitation");
    setPending("");
  }
  async function access(input: Change, id = current?.id) {
    if (!id) return;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await request(path + "/" + id + "/access", input);
      if (input.action === "accept") clearInvite();
      setInfo(
        input.action === "invite"
          ? "Invitation sent to the local inbox."
          : "Access updated.",
      );
      await refresh(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const clients = list.filter((w) => w.role === "owner");
  if (!ready) return <main>Loading…</main>;
  return (
    <div className="identity">
      <header>
        <div className="wrap flex items-center justify-between gap-2">
          <a href="/" className="flex items-center gap-2 font-bold text-xl">
            <span className="logo">
              <Navigation fill="white" size={20} />
            </span>
            GrowthPilot
          </a>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await request("/api/auth/sign-out", {});
                location.replace("/account");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <LogOut size={16} />
            Sign out
          </Button>
        </div>
      </header>
      <main className="wrap pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 my-7">
          <div>
            <h1>My workspaces</h1>
            <p>{user.email}</p>
            <details className="mt-3 max-w-lg text-sm">
              <summary className="cursor-pointer font-semibold underline">
                Getting started
              </summary>
              <ol className="list-decimal space-y-2 pl-5 pt-3">
                <li>Enable MFA, then create or select the right workspace.</li>
                <li>
                  Verify your brand facts and call to action before compiling a
                  campaign.
                </li>
                <li>
                  Generate drafts in Content Studio. Check sources and image
                  rights before requesting review.
                </li>
                <li>
                  Confirm the destination and time zone. Schedule only approved
                  content. Check the Calendar for delivery status.
                </li>
                <li>
                  If a delivery is uncertain, pause the workspace and check the
                  destination before retrying. Contact your workspace owner
                  without sharing tokens or passwords.
                </li>
              </ol>
            </details>
          </div>
          <div className="flex flex-wrap gap-3">
            {list.length > 0 && (
              <select
                aria-label="Active workspace"
                value={current?.id ?? ""}
                disabled={busy}
                onChange={(e) => {
                  setCreating(false);
                  setInfo("");
                  localStorage.setItem(storage, e.target.value);
                  void refresh(e.target.value);
                }}
              >
                {list.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
            {user.mfa && (
              <Button onClick={() => setCreating(!creating)} disabled={busy}>
                <Plus size={16} />
                {creating ? "Cancel" : "New workspace"}
              </Button>
            )}
          </div>
        </div>
        {error && (
          <div role="alert">
            {error}{" "}
            <button className="link" onClick={() => refresh()}>
              Refresh
            </button>
          </div>
        )}
        {info && (
          <p role="status" className="notice">
            {info}
          </p>
        )}
        {pending && (
          <section className="panel mb-5">
            <h2>Workspace invitation</h2>
            <p className="my-3">
              Accept using the verified address that received this link.
            </p>
            <Button
              disabled={busy}
              onClick={() =>
                access(
                  { action: "accept", token: pending.split(".")[1]! },
                  pending.split(".")[0],
                )
              }
            >
              Accept invitation
            </Button>{" "}
            <Button variant="outline" onClick={clearInvite}>
              Dismiss
            </Button>
          </section>
        )}
        <div className="grid md:grid-cols-[1.6fr_1fr] gap-5 items-start">
          <div className="grid gap-5 min-w-0">
            {creating ? (
              <section className="panel">
                <h2>
                  <Building2 />
                  New workspace
                </h2>
                <form
                  method="post"
                  className="mt-4"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(true);
                    setError("");
                    setInfo("");
                    try {
                      const result = await request<{ id: string }>(
                        path,
                        Object.fromEntries(new FormData(event.currentTarget)),
                      );
                      setCreating(false);
                      await refresh(result.id);
                    } catch (e) {
                      setError((e as Error).message);
                      setBusy(false);
                    }
                  }}
                >
                  <label>
                    Business name
                    <input name="name" required maxLength={80} />
                  </label>
                  <label>
                    Time zone
                    <input
                      name="timezone"
                      defaultValue={
                        Intl.DateTimeFormat().resolvedOptions().timeZone
                      }
                      required
                    />
                  </label>
                  <label>
                    Locale
                    <select name="locale">
                      <option>en-US</option>
                      <option>en-GB</option>
                    </select>
                  </label>
                  <label>
                    City
                    <input name="city" maxLength={80} />
                  </label>
                  <label>
                    Service
                    <input name="service" maxLength={140} />
                  </label>
                  <label>
                    Call to action
                    <input name="cta" placeholder="/quote" maxLength={100} />
                  </label>
                  <Button disabled={busy}>Create workspace</Button>
                </form>
              </section>
            ) : current ? (
              <>
                <section className="hero">
                  <div className="eyebrow">
                    <LockKeyhole size={15} />
                    {current.role}
                  </div>
                  <h2>{current.name}</h2>
                  <span>
                    {current.timezone} · {current.locale}
                  </span>
                  <a
                    className="mt-5 flex w-fit items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-teal-900"
                    href={"/workspace/brand/" + current.id}
                  >
                    Open Brand Hub <span aria-hidden>→</span>
                  </a>
                  {current.role !== "viewer" && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/reviews/" + current.id}
                    >
                      Approval queue
                    </a>
                  )}
                  {current.role !== "viewer" && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/calendar/" + current.id}
                    >
                      Calendar
                    </a>
                  )}
                  {["owner", "reviewer"].includes(current.role) && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/portal/" + current.id}
                    >
                      Client portal
                    </a>
                  )}
                  {current.role === "owner" && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/billing/" + current.id}
                    >
                      Billing
                    </a>
                  )}
                  {current.role !== "reviewer" && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/insights/" + current.id}
                    >
                      Insights
                    </a>
                  )}
                  {current.role === "owner" && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/automation/" + current.id}
                    >
                      Automation
                    </a>
                  )}
                  {["owner", "editor"].includes(current.role) && (
                    <a
                      className="mt-4 block font-semibold underline"
                      href={"/workspace/plan/" + current.id}
                    >
                      Campaign planner
                    </a>
                  )}
                </section>
                {current.role !== "viewer" && (
                  <Notices
                    key={current.id}
                    wid={current.id}
                    link={
                      "/workspace/" +
                      (current.role === "reviewer" ? "portal/" : "reviews/") +
                      current.id
                    }
                  />
                )}
                {clients.length > 1 && (
                  <section className="panel" aria-label="Clients">
                    <h2>
                      <Users />
                      Clients
                    </h2>
                    {clients.map((c) => (
                      <p key={c.id} className="my-3">
                        <a
                          className="underline"
                          href={"/workspace/portal/" + c.id}
                        >
                          {c.name} portal
                        </a>
                        {" / "}
                        <a
                          className="underline"
                          href={"/workspace/automation/" + c.id}
                        >
                          {c.name} automation
                        </a>
                      </p>
                    ))}
                  </section>
                )}
                <section className="panel">
                  <h2>
                    <Building2 />
                    Business profile
                  </h2>
                  <dl>
                    {[
                      ["City", current.city],
                      ["Service", current.service],
                      ["Call to action", current.cta],
                    ].map(([field, value]) => (
                      <div key={field}>
                        <dt>{field}</dt>
                        <dd>{value || "Not set"}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                {current.role === "owner" && (
                  <Team
                    google={user.google}
                    key={current.id}
                    detail={current}
                    busy={busy}
                    access={access}
                  />
                )}
              </>
            ) : (
              <section className="panel">
                <h2>
                  <Users />
                  {busy ? "Loading workspaces…" : "No workspaces yet"}
                </h2>
                <p className="my-3">
                  {!busy &&
                    (user.mfa
                      ? "Create a workspace or accept an invitation."
                      : "Set up MFA to create a workspace, or use an invitation to join a team.")}
                </p>
              </section>
            )}
          </div>
          <Security mfa={user.mfa} google={user.google} />
        </div>
      </main>
    </div>
  );
}
