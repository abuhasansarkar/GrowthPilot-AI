"use client";
import { useState } from "react";
import { Copy, FileChartColumn, Link2, Printer } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  readable as contrast,
  shareDays,
  type ClientReport,
  type ReportDesk,
} from "../../../../../packages/contracts/office";
import { day } from "../../../../../packages/contracts/planner";
import { ReportView } from "../../report-view";
import { Weekly } from "./weekly";
import { useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill, readable } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
type Panel = Resource<ReportDesk> & { data: ReportDesk; path: string };
const tones = { draft: "warn", published: "good", withdrawn: "plain" } as const;
export function ReportScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Client reports">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const path = "/v1/workspaces/" + wid + "/client-reports";
  const desk = useResource<ReportDesk>(path);
  const [id, select] = useState("");
  const { data, version, busy } = desk;
  const report = data?.reports.find((r) => r.id === id) ?? data?.reports[0];
  const panel = data && { ...desk, data, path };
  return (
    <main className="page stack">
      <div className="stack print:hidden">
        <PageHead title="Client reports">
          {data?.owner
            ? "A saved summary under your own name. Costs and margins never appear in it."
            : "Reports the owner shared with this workspace."}
        </PageHead>
        <Messages {...desk} retry={() => void desk.load()} />
      </div>
      {!panel && !desk.error && <Loading />}
      {panel?.data.owner && (
        <div className="cols halves print:hidden">
          <div className="stack gap-[18px]!">
            <form
              key={"r" + version}
              className="card stack"
              onChange={() => panel.mark(true)}
              onSubmit={onSubmit(
                (f) =>
                  void panel
                    .send(
                      {
                        action: "create",
                        title: text(f, "title"),
                        from: text(f, "from"),
                        to: text(f, "to"),
                        note: text(f, "note"),
                        sales: f.get("sales") === "on",
                      },
                      "Draft created. Read it, then publish.",
                    )
                    .then((saved) => saved && select(saved.reports[0]!.id)),
              )}
            >
              <h2>New report</h2>
              <div className="fields">
                <label>
                  Title
                  <input
                    name="title"
                    required
                    maxLength={120}
                    defaultValue="Marketing report"
                  />
                </label>
                <label>
                  From
                  <input
                    name="from"
                    type="date"
                    required
                    max={panel.data.today}
                    defaultValue={day(panel.data.today, -29)}
                  />
                </label>
                <label>
                  To
                  <input
                    name="to"
                    type="date"
                    required
                    max={panel.data.today}
                    defaultValue={panel.data.today}
                  />
                </label>
              </div>
              <label>
                What should the client know?
                <textarea name="note" rows={4} maxLength={2000} />
              </label>
              <label className="row">
                <input type="checkbox" name="sales" />
                Include net sales from Sales CRM
              </label>
              <div>
                <Button type="submit" disabled={busy}>
                  Create draft
                </Button>
              </div>
            </form>
            <Brand key={"b" + version} {...panel} />
          </div>
          <Weekly wid={wid} />
        </div>
      )}
      {panel && !panel.data.reports.length && (
        <Empty title="No report yet" icon={FileChartColumn}>
          <p>
            {panel.data.owner
              ? "Create a draft from the form."
              : "The owner has not published one."}
          </p>
        </Empty>
      )}
      {panel && report && (
        <>
          <div className="card stack print:hidden">
            <div className="row between">
              <label>
                Report
                <select
                  className="pr-10"
                  value={report.id}
                  onChange={(e) => select(e.target.value)}
                >
                  {panel.data.reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.content.title} · {readable(r.content.to)}
                      {r.state === "published" ? "" : " · " + r.state}
                    </option>
                  ))}
                </select>
              </label>
              <Button variant="outline" onClick={() => print()}>
                <Printer aria-hidden /> Print or save as PDF
              </Button>
            </div>
            {panel.data.owner && <Manage r={report} panel={panel} />}
          </div>
          <ReportView content={report.content} logo={report.logo} />
        </>
      )}
    </main>
  );
}
function Brand({ data, busy, send, run, set, mark, path, fail }: Panel) {
  const { brand } = data;
  const [accent, color] = useState(brand.accent);
  return (
    <section className="card stack">
      <h2>Report brand</h2>
      <form
        className="stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit(
          (f) =>
            void send(
              {
                action: "brand",
                revision: brand.revision,
                brand: {
                  name: text(f, "name"),
                  contact: text(f, "contact"),
                  accent,
                },
              },
              "Brand saved. New reports use it.",
            ),
        )}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <label>
            Name on the report
            <input
              name="name"
              required
              maxLength={80}
              defaultValue={brand.name}
            />
          </label>
          <label>
            Contact line
            <input
              name="contact"
              maxLength={160}
              defaultValue={brand.contact}
            />
          </label>
          <label>
            Accent color
            <input
              type="color"
              value={accent}
              onChange={(e) => color(e.target.value)}
            />
          </label>
        </div>
        {!contrast(accent) && (
          <p role="alert" className="banner warn">
            White text is hard to read on this color. Choose a darker one.
          </p>
        )}
        <div>
          <Button
            type="submit"
            variant="outline"
            disabled={busy || !contrast(accent)}
          >
            Save brand
          </Button>
        </div>
      </form>
      <label>
        {brand.logo ? "Replace logo" : "Add a logo"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 2000000)
              return fail("Use a JPEG, PNG or WebP up to 2 MB.");
            const body = new FormData();
            body.set("image", file);
            void run(async () => {
              const response = await fetch(path + "/logo", {
                method: "POST",
                body,
              });
              const result = await response.json().catch(() => null);
              if (!response.ok)
                throw Error(result?.message ?? "The logo was not saved.");
              set(result as ReportDesk);
            }, "Logo saved. New reports use it.");
          }}
        />
      </label>
      {brand.logo && (
        <img src={brand.logo} alt="Current logo" className="max-h-16 w-fit" />
      )}
    </section>
  );
}
function Manage({ r, panel }: { r: ClientReport; panel: Panel }) {
  const { data, busy, send, path } = panel,
    when = useWhen();
  const [copied, tell] = useState(false);
  const change = (action: "publish" | "withdraw", done: string) =>
    void send({ action, id: r.id, revision: r.revision }, done);
  const open = (s: ClientReport["shares"][number]) =>
    !s.revoked && new Date(s.expires) > new Date();
  return (
    <>
      <div className="row">
        <Pill tone={tones[r.state]}>
          {r.state === "draft"
            ? "Draft, only you see it"
            : r.state === "published"
              ? "Published to this workspace"
              : "Withdrawn"}
        </Pill>
        {r.state === "draft" && (
          <Button
            disabled={busy}
            onClick={() => {
              if (confirm("Publish this report to every member?"))
                change("publish", "Report published.");
            }}
          >
            Publish
          </Button>
        )}
        {r.state === "published" && (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (
                confirm("Withdraw this report and turn off all of its links?")
              )
                change("withdraw", "Report withdrawn. Its links are off.");
            }}
          >
            Withdraw
          </Button>
        )}
      </div>
      {r.state === "published" && (
        <form
          className="row items-end"
          onSubmit={onSubmit((f) => {
            tell(false);
            void send(
              { action: "share", id: r.id, days: Number(text(f, "days")) },
              "Link created. Copy it now, it is shown once.",
            );
          })}
        >
          <label>
            Link works for
            <select name="days" defaultValue={7}>
              {[1, 7, 14, shareDays].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "day" : "days"}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" disabled={busy}>
            <Link2 aria-hidden /> Create link
          </Button>
        </form>
      )}
      {data.link && (
        <div className="banner stack">
          <label>
            Report link
            <input
              readOnly
              value={data.link}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="row">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(data.link!)
                  .then(() => tell(true))
                  .catch(() => panel.fail("Select the link and copy it."))
              }
            >
              <Copy aria-hidden /> {copied ? "Copied" : "Copy link"}
            </Button>
            <span>Anyone with this link can read the report.</span>
          </div>
        </div>
      )}
      {!!r.shares.length && (
        <ul className="divided" aria-label="Report links">
          {r.shares.map((s) => (
            <li key={s.id} className="row between">
              <span>
                {open(s)
                  ? "Works until " + when(s.expires)
                  : s.revoked
                    ? "Turned off"
                    : "Expired " + when(s.expires)}
                <small className="meta block">
                  Opened {s.views} {s.views === 1 ? "time" : "times"}
                  {s.last && ", last " + when(s.last)}
                </small>
              </span>
              {open(s) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void send(
                      { id: s.id },
                      "Link turned off.",
                      path + "/revoke",
                    )
                  }
                >
                  Turn off
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
