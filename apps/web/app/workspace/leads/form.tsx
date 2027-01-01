"use client";
import { useRef, useState } from "react";
import { Copy, Download, ExternalLink, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "../../../../../packages/ui/components/button";
import { setup, type Desk } from "../../../../../packages/contracts/leads";
import { onSubmit, text, type Resource } from "../resource";
import css from "./leads.module.css";
const problems: Record<string, string> = {
  intro: "Keep the introduction under 300 characters.",
  services:
    "Write one to twelve services, one on each line. Each has up to 60 characters and appears once.",
  thanks: "Write up to 300 characters that people read after sending.",
  call: "Enter a phone number with its area code, or leave it empty.",
};
export function Form({
  desk,
  path,
  close,
}: {
  desk: Resource<Desk> & { data: Desk };
  path: string;
  close: () => void;
}) {
  const { form } = desk.data;
  const [problem, warn] = useState<{ field: string; text: string }>();
  const save = (active: boolean) => (f: FormData) => {
    const checked = setup.safeParse({
      intro: text(f, "intro"),
      services: text(f, "services")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      thanks: text(f, "thanks"),
      call: text(f, "call") || null,
      photo: f.get("photo") === "on",
    });
    if (!checked.success) {
      const field = String(checked.error.issues[0]?.path[0] ?? "services");
      warn({ field, text: problems[field] ?? problems.services! });
      document.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    warn(undefined);
    void desk
      .send(
        {
          action: "form",
          revision: form.revision,
          active,
          setup: checked.data,
        },
        active
          ? form.active
            ? "Form saved."
            : "Your form is open. Share the address below."
          : "The form is closed. Nobody can send a request now.",
        path,
      )
      .then((saved) => saved && close());
  };
  const element = useRef<HTMLFormElement>(null);
  const mark = (field: string) =>
    problem?.field === field
      ? { "aria-invalid": true as const, "aria-describedby": "setup-" + field }
      : {};
  const hint = (field: string) =>
    problem?.field === field && (
      <p role="alert" className={css.issue} id={"setup-" + field}>
        {problem.text}
      </p>
    );
  return (
    <form
      ref={element}
      className="card stack"
      noValidate
      onChange={(e) => {
        desk.mark(true);
        if ((e.target as unknown as HTMLInputElement).name === problem?.field)
          warn(undefined);
      }}
      onSubmit={onSubmit(save(true))}
    >
      <div>
        <h2>{form.active ? "Edit your quote form" : "Open your quote form"}</h2>
        <p>
          A short form with its own address. Put it on your website, in your
          posts and on your van. You hear about every request at once.
        </p>
      </div>
      <div className="cols halves">
        <div className="stack">
          <label>
            Services to choose from
            <textarea
              name="services"
              rows={6}
              defaultValue={form.setup.services.join("\n")}
              {...mark("services")}
            />
          </label>
          {hint("services") || (
            <p className="hint">One on each line, up to twelve.</p>
          )}
          <label>
            <input
              type="checkbox"
              name="photo"
              defaultChecked={form.setup.photo}
            />
            People can add a photo of the job
          </label>
        </div>
        <div className="stack">
          <label>
            Introduction
            <textarea
              name="intro"
              rows={2}
              maxLength={300}
              defaultValue={form.setup.intro}
              {...mark("intro")}
            />
          </label>
          {hint("intro")}
          <label>
            Message after sending
            <textarea
              name="thanks"
              rows={2}
              maxLength={300}
              defaultValue={form.setup.thanks}
              {...mark("thanks")}
            />
          </label>
          {hint("thanks")}
          <label>
            Phone number for people in a hurry
            <input
              name="call"
              type="tel"
              maxLength={40}
              placeholder="Optional"
              defaultValue={form.setup.call ?? ""}
              {...mark("call")}
            />
          </label>
          {hint("call")}
        </div>
      </div>
      <div className="row">
        <Button type="submit" disabled={desk.busy}>
          {form.active ? "Save form" : "Open the form"}
        </Button>
        {form.active && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={desk.busy}
              onClick={() => {
                if (
                  confirm(
                    "Close the form? People who open its address are told to contact you directly.",
                  )
                )
                  save(false)(new FormData(element.current!));
              }}
            >
              Close the form
            </Button>
            <button
              type="button"
              className={"link " + css.erase}
              disabled={desk.busy}
              onClick={() => {
                if (
                  confirm(
                    "Get a new address? The old one, its QR code and the form on your website stop working.",
                  )
                )
                  void desk.send(
                    { action: "replace", revision: form.revision },
                    "New address created. Replace the old one everywhere.",
                    path,
                  );
              }}
            >
              Get a new address
            </button>
          </>
        )}
      </div>
    </form>
  );
}
export function Share({
  form,
  business,
}: {
  form: Desk["form"];
  business: string;
}) {
  const [note, tell] = useState(""),
    code = useRef<SVGSVGElement>(null);
  if (!form.active || !form.url)
    return (
      <section className="card stack" aria-label="Your form">
        <h2>Your form is closed</h2>
        <p>Nobody can send a request. Open it under “Edit the form”.</p>
      </section>
    );
  const url = form.url,
    embed =
      '<script async src="' +
      form.script +
      '" data-form="' +
      url.split("/").at(-1) +
      '"></script>';
  const copy = (value: string, done: string) =>
    void navigator.clipboard.writeText(value).then(
      () => tell(done),
      () => tell("Select the text and copy it."),
    );
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(code.current!)], {
        type: "image/svg+xml",
      }),
    );
    link.download = "quote-form.svg";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <section className="card stack" aria-label="Your form">
      <h2>
        <QrCode aria-hidden />
        Share your form
      </h2>
      <label>
        Address for posts and messages
        <input readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <div className="row">
        <Button
          size="sm"
          variant="outline"
          onClick={() => copy(url, "Address copied.")}
        >
          <Copy aria-hidden />
          Copy address
        </Button>
        <a className="link" href={url} target="_blank" rel="noreferrer">
          Open it <ExternalLink className="inline" size={14} aria-hidden />
        </a>
        <span role="status" className="meta">
          {note}
        </span>
      </div>
      <details className="more">
        <summary>QR code for your van, cards and signs</summary>
        <div className={css.code}>
          <QRCodeSVG
            ref={code}
            value={url}
            size={176}
            marginSize={4}
            level="M"
            title={"Quote form of " + business}
          />
          <Button size="sm" variant="outline" onClick={download}>
            <Download aria-hidden />
            Download for printing
          </Button>
        </div>
      </details>
      <details className="more">
        <summary>Put it on your website</summary>
        <div className="stack tight">
          <p>
            Paste this line where the form should appear. In WordPress, add a
            “Custom HTML” block.
          </p>
          <code className="code">{embed}</code>
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => copy(embed, "Code copied.")}
          >
            <Copy aria-hidden />
            Copy code
          </Button>
        </div>
      </details>
    </section>
  );
}
