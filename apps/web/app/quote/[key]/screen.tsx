"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Camera, CircleCheckBig, FileX2, Phone, Send, X } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  dial,
  sources,
  submission,
  type PublicForm,
} from "../../../../../packages/contracts/leads";
import { request } from "../../request";
import { smaller } from "../../picture";
import css from "./quote.module.css";
// In the order of the page, so the first mistake is the one to look at.
const fields = [
  "service",
  "message",
  "photo",
  "name",
  "area",
  "phone",
  "email",
  "heard",
];
const messages: Record<string, string> = {
  name: "Enter your name.",
  phone: "Enter a phone number or an email address, so we can reach you.",
  email: "Check the email address.",
  service: "Choose what you need.",
  area: "Use up to 80 characters.",
  message: "Use up to 2,000 characters.",
  photo: "Choose another picture, or send the form without one.",
};
const text = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();
// The link of a post names the post. The website around an embedded form passes it on.
function origin() {
  const query = new URLSearchParams(location.search);
  const [source, medium, campaign, content] = [
    "source",
    "medium",
    "campaign",
    "content",
  ].map((name) => query.get("utm_" + name)?.slice(0, 200));
  return source && medium && campaign && content
    ? { source, medium, campaign, content }
    : null;
}
export function QuoteScreen({
  form: key,
  framed,
}: {
  form: string;
  framed: boolean;
}) {
  const path = "/v1/quote/" + encodeURIComponent(key);
  const [form, set] = useState<PublicForm>(),
    [failed, fail] = useState(""),
    // One text for each field, and "" for the form as a whole.
    [problems, warn] = useState<Record<string, string>>({}),
    [photo, attach] = useState<{ url: string; data: string }>(),
    [busy, wait] = useState<"" | "photo" | "send">(""),
    [sent, finish] = useState(false);
  const page = useRef<HTMLElement>(null),
    done = useRef<HTMLHeadingElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const result = await request<PublicForm>(
        path,
        undefined,
        undefined,
        signal,
      );
      set(result);
      return result;
    },
    [path],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch((e: Error) => {
      if (!controller.signal.aborted) fail(e.message);
    });
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (form) document.title = "Ask " + form.business + " for a quote";
  }, [form]);
  // The frame on the website of the business grows with the form.
  useEffect(() => {
    if (!framed || !page.current) return;
    const tell = () =>
      parent.postMessage(
        { quoteForm: key, height: Math.ceil(page.current!.scrollHeight) },
        "*",
      );
    const watch = new ResizeObserver(tell);
    watch.observe(page.current);
    return () => watch.disconnect();
  }, [framed, key]);
  useEffect(() => {
    if (!sent) return;
    done.current?.focus({ preventScroll: true });
    done.current?.scrollIntoView({ block: "center" });
  }, [sent]);
  const british = form?.locale === "en-GB";
  async function choose(file?: File) {
    if (!file) return;
    wait("photo");
    warn({});
    try {
      attach(await smaller(file));
    } catch {
      attach(undefined);
      warn({
        photo:
          "This picture could not be opened. Use a JPEG or PNG, or send the form without one.",
      });
    } finally {
      wait("");
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form || busy) return;
    const f = new FormData(e.currentTarget);
    const values = {
      token: form.token,
      name: text(f, "name"),
      phone: text(f, "phone") || null,
      email: text(f, "email") || null,
      service: text(f, "service"),
      area: text(f, "area"),
      message: text(f, "message"),
      heard: text(f, "heard") || null,
      photo: photo?.data ?? null,
      news: f.get("news") === "on",
      company_site: text(f, "company_site"),
      utm: origin(),
    };
    const checked = submission.safeParse(values);
    if (!checked.success) {
      const wrong = new Set(checked.error.issues.map((i) => String(i.path[0])));
      if (!values.phone && !values.email) wrong.add("phone");
      const list = fields.filter((f) => wrong.has(f));
      warn(
        Object.fromEntries(
          list.map((f) => [
            f,
            f === "phone" && values.phone
              ? "Check the phone number. Include the area code."
              : (messages[f] ?? ""),
          ]),
        ),
      );
      const page = e.currentTarget;
      requestAnimationFrame(() =>
        page.querySelector<HTMLElement>(`[name="${list[0]}"]`)?.focus(),
      );
      return;
    }
    wait("send");
    warn({});
    try {
      try {
        await request(path, values);
      } catch (e) {
        if ((e as { code?: string }).code !== "stale_form") throw e;
        // The page was open since yesterday. A new pass needs a moment to count.
        const { token } = await load();
        await new Promise((r) => setTimeout(r, 2500));
        await request(path, { ...values, token });
      }
      finish(true);
    } catch (e) {
      const error = e as Error & { status?: number };
      warn({
        "":
          error.status === 429
            ? "Too many requests came from your network. Please wait ten minutes, or call."
            : error.message,
      });
    } finally {
      wait("");
    }
  }
  const mark = (field: string) =>
    problems[field]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": "problem-" + field,
        }
      : {};
  const hint = (field: string) =>
    problems[field] && (
      <span className={css.problem} id={"problem-" + field} role="alert">
        {problems[field]}
      </span>
    );
  const call = form?.setup.call && (
    <a className={css.call} href={"tel:" + dial(form.setup.call)}>
      <Phone aria-hidden />
      <span>
        In a hurry? Call <b>{form.setup.call}</b>
      </span>
    </a>
  );
  return (
    <main
      ref={page}
      className={css.page + (framed ? " " + css.framed : "")}
      aria-busy={!form && !failed}
    >
      {failed ? (
        <div className={css.sheet + " " + css.thanks}>
          <FileX2 aria-hidden />
          <h1>This form is not available</h1>
          <p role="alert">{failed}</p>
        </div>
      ) : !form ? (
        <div className={css.sheet} role="status" aria-label="Loading">
          <i className={css.ghost} />
          <i className={css.ghost} />
          <i className={css.ghost} />
        </div>
      ) : sent ? (
        <div className={css.sheet + " " + css.thanks}>
          <CircleCheckBig aria-hidden />
          <h1 ref={done} tabIndex={-1}>
            Your request is with {form.business}
          </h1>
          <p>{form.setup.thanks}</p>
          {call}
          <button
            type="button"
            className="link"
            onClick={() => {
              attach(undefined);
              finish(false);
              void load().catch((e: Error) => fail(e.message));
            }}
          >
            Send another request
          </button>
        </div>
      ) : (
        <form
          className={css.sheet}
          method="post"
          noValidate
          onSubmit={submit}
          onChange={(e) => {
            const { name } = e.target as unknown as HTMLInputElement;
            // An email address also answers the question for a phone number.
            if (problems[name] || (name === "email" && problems.phone))
              warn(
                Object.fromEntries(
                  Object.entries(problems).filter(
                    ([f]) => f !== name && !(name === "email" && f === "phone"),
                  ),
                ),
              );
          }}
        >
          <header>
            <h1>Ask {form.business} for a quote</h1>
            {form.setup.intro && <p>{form.setup.intro}</p>}
            {call}
          </header>
          <label>
            What do you need?
            {form.setup.services.length < 2 ? (
              <input
                name="service"
                readOnly
                value={form.setup.services[0]}
                {...mark("service")}
              />
            ) : (
              <select
                name="service"
                required
                defaultValue=""
                {...mark("service")}
              >
                <option value="" disabled>
                  Choose one
                </option>
                {form.setup.services.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
          </label>
          {hint("service")}
          <label>
            Tell us more
            <textarea
              name="message"
              rows={4}
              maxLength={2000}
              placeholder="Size, condition and when you need it"
              {...mark("message")}
            />
          </label>
          {hint("message")}
          {form.setup.photo && (
            <div className={css.photo}>
              {photo ? (
                <>
                  <img src={photo.url} alt="The picture you will send" />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      attach(undefined);
                      if (picker.current) picker.current.value = "";
                    }}
                  >
                    <X aria-hidden />
                    Remove picture
                  </Button>
                </>
              ) : (
                <label>
                  <Camera aria-hidden />
                  <span>
                    {busy === "photo"
                      ? "Preparing the picture…"
                      : "Add a photo"}
                    <small>Optional. It helps us give a closer price.</small>
                  </span>
                  <input
                    ref={picker}
                    name="photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={!!busy}
                    onChange={(e) => void choose(e.target.files?.[0])}
                    {...mark("photo")}
                  />
                </label>
              )}
            </div>
          )}
          {hint("photo")}
          <div className={css.pair}>
            <div>
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                  {...mark("name")}
                />
              </label>
              {hint("name")}
            </div>
            <div>
              <label>
                {british ? "Postcode or town" : "ZIP code or city"}
                <input
                  name="area"
                  autoComplete="postal-code"
                  maxLength={80}
                  {...mark("area")}
                />
              </label>
              {hint("area")}
            </div>
            <div>
              <label>
                Phone
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  {...mark("phone")}
                />
              </label>
              {hint("phone")}
            </div>
            <div>
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  {...mark("email")}
                />
              </label>
              {hint("email")}
            </div>
          </div>
          <p className={css.small}>
            One of them is enough: a phone number or an email address.
          </p>
          <label>
            How did you find us?
            <select name="heard" defaultValue="">
              <option value="">Prefer not to say</option>
              {Object.entries(sources).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {form.news && (
            <label className={css.agree}>
              <input type="checkbox" name="news" />
              <span>
                {form.business} may also send me emails with tips and offers. I
                can stop them at any time.
              </span>
            </label>
          )}
          <div className={css.trap} aria-hidden="true">
            <label>
              Leave this field empty
              <input name="company_site" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {problems[""] && (
            <p role="alert" className="banner bad">
              {problems[""]}
            </p>
          )}
          <Button type="submit" disabled={!!busy} className={css.send}>
            <Send aria-hidden />
            {busy === "send" ? "Sending…" : "Send request"}
          </Button>
          <p className={css.small}>
            {form.business} receives these details to answer your request, along
            with the post or ad that brought you here.{" "}
            <a
              className="link"
              href="/privacy"
              target="_blank"
              rel="noreferrer"
            >
              Privacy
            </a>
          </p>
        </form>
      )}
    </main>
  );
}
