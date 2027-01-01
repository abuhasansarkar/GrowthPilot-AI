"use client";
import { useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import { wall } from "../../../../../packages/contracts/calendar";
import {
  addDays,
  command,
  sourceNames,
  type Command,
  type Source,
} from "../../../../../packages/contracts/leads";
import { day } from "../../../../../packages/contracts/planner";
import { onSubmit, text } from "../resource";
import css from "./leads.module.css";
const problems: Record<string, string> = {
  name: "Enter a name, such as Dana or Walk-in.",
  phone: "Enter a phone number with its area code, or leave it empty.",
  email: "Enter a full email address, or leave it empty.",
  service: "Enter what the person needs.",
  day: "Choose a day of the last " + addDays + " days.",
};
// Most customers of a local business call. Without them the sources would be wrong.
export function Call({
  services,
  timezone,
  busy,
  mark,
  send,
  close,
}: {
  services: string[];
  timezone: string;
  busy: boolean;
  mark: () => void;
  send: (input: Command, name: string) => void;
  close: () => void;
}) {
  const [problem, warn] = useState<{ field: string; text: string }>();
  const [today] = useState(() => wall(Date.now(), timezone).slice(0, 10));
  const bad = (field: string) =>
    problem?.field === field
      ? { "aria-invalid": true as const, "aria-describedby": "call-" + field }
      : {};
  const hint = (field: string) =>
    problem?.field === field && (
      <p role="alert" className={css.issue} id={"call-" + field}>
        {problem.text}
      </p>
    );
  return (
    <form
      className="card stack"
      noValidate
      aria-labelledby="call-title"
      onChange={(e) => {
        mark();
        if ((e.target as unknown as HTMLInputElement).name === problem?.field)
          warn(undefined);
      }}
      onSubmit={onSubmit((f) => {
        const input = command.safeParse({
          action: "add",
          day: text(f, "day"),
          name: text(f, "name"),
          phone: text(f, "phone") || null,
          email: text(f, "email") || null,
          service: text(f, "service"),
          area: text(f, "area"),
          message: text(f, "message"),
          heard: (text(f, "heard") || null) as Source | null,
        });
        if (!input.success) {
          const field = Object.keys(problems).find((k) =>
            input.error.issues.some((i) => i.path[0] === k),
          );
          warn({
            field: field ?? "name",
            text: problems[field ?? "name"]!,
          });
          document
            .querySelector<HTMLElement>(`form [name="${field ?? "name"}"]`)
            ?.focus();
          return;
        }
        warn(undefined);
        send(input.data, text(f, "name"));
      })}
    >
      <div>
        <h2 id="call-title">Add a call or visit</h2>
        <p>
          Ask how the person found you. Then the monthly page shows what really
          brings customers, not only the form.
        </p>
      </div>
      <div className={css.call}>
        <div className="stack tight">
          <label>
            Name
            <input name="name" maxLength={80} autoFocus {...bad("name")} />
          </label>
          {hint("name")}
        </div>
        <div className="stack tight">
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              maxLength={40}
              placeholder="Optional"
              {...bad("phone")}
            />
          </label>
          {hint("phone")}
        </div>
        <div className="stack tight">
          <label>
            Email
            <input
              name="email"
              type="email"
              maxLength={254}
              placeholder="Optional"
              {...bad("email")}
            />
          </label>
          {hint("email")}
        </div>
        <div className="stack tight">
          <label>
            What they need
            <input
              name="service"
              maxLength={60}
              list="call-services"
              defaultValue={services.length === 1 ? services[0] : ""}
              {...bad("service")}
            />
          </label>
          <datalist id="call-services">
            {services.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {hint("service")}
        </div>
        <label>
          How they found you
          <select name="heard" defaultValue="">
            <option value="">Did not say</option>
            {Object.entries(sourceNames).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="stack tight">
          <label>
            Day
            <input
              name="day"
              type="date"
              defaultValue={today}
              min={day(today, -addDays)}
              max={today}
              {...bad("day")}
            />
          </label>
          {hint("day")}
        </div>
        <label>
          ZIP code or city
          <input name="area" maxLength={80} placeholder="Optional" />
        </label>
      </div>
      <label>
        Note
        <textarea name="message" rows={2} maxLength={2000} />
      </label>
      <div className="row">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Add to Answered"}
        </Button>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
