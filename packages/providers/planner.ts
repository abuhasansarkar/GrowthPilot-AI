import { z } from "zod";
import {
  channels,
  channelList,
  day,
  defaultDays,
  planSchema,
  Correction,
  parseCommand,
  type Plan,
  type Brief,
  type Source,
} from "../contracts/planner";
import { brand } from "../contracts/access";
import { model, modelCost, reasoning } from "./model";
function requireInput(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Correction(message);
}
export function compile(
  b: Brief,
  sources: Source[],
  ctas: string[],
  edited?: Plan["weeks"],
  regen?: number,
): Plan {
  const source = sources.find((s) => s.id === b.source);
  requireInput(source, "Select an approved service in Brand Hub.");
  requireInput(
    b.command && b.goal && b.audience,
    "Enter a command, goal and target audience.",
  );
  parseCommand(b.command);
  requireInput(
    ctas.includes(b.cta) && /^\/(?!\/)[\w/-]+$/.test(b.cta),
    "Choose an approved internal CTA.",
  );
  requireInput(
    z.iso.date().safeParse(b.start).success && b.start < "9999-12-01",
    "Choose a four-week start date.",
  );
  requireInput(
    brand.shape.timezone.safeParse(b.timezone).success,
    "Use a valid IANA timezone.",
  );
  requireInput(
    /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time),
    "Choose one valid local time.",
  );
  const blocked = b.blackouts
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  requireInput(
    blocked.every((d) => z.iso.date().safeParse(d).success),
    "Use comma-separated YYYY-MM-DD blackout dates.",
  );
  const total = channels.reduce((n, c) => n + (b[c] ?? 0), 0);
  requireInput(total, "Select " + channelList + ".");
  requireInput(
    total <= b.budget,
    "Insufficient credits. Raise the draft budget or reduce deliverables.",
  );
  const dates = Array.from({ length: 28 }, (_, i) => day(b.start, i));
  const days = b.days ?? defaultDays;
  const allowed = dates.filter(
    (d) => days.includes(new Date(d).getUTCDay()) && !blocked.includes(d),
  );
  const slots = dates
    .map((_, i) => i)
    .filter((i) => i % 7 === 0)
    .map((i) =>
      allowed
        .filter((d) => dates.indexOf(d) >= i && dates.indexOf(d) < i + 7)
        .slice(0, b.frequency),
    );
  const order = [
    ...slots.flatMap((s) => s.slice(0, 1)),
    ...slots.flatMap((s) => s.slice(1)),
  ];
  requireInput(
    total <= order.length || edited,
    "Too few posting days for " +
      total +
      " posts. Add a posting day, raise the weekly maximum or lower the counts.",
  );
  const goals = [
    "Introduce",
    "Explain the process for",
    "Answer common questions about",
    "Invite quote requests for",
  ];
  const weeks: Plan["weeks"] = edited
    ? structuredClone(edited)
    : goals.map((g, i) => ({
        goal: (
          g +
          " " +
          source.value +
          " for " +
          b.audience +
          " - " +
          b.goal +
          (source.audit[i] ? ". Also fix: " + source.audit[i] : "")
        ).slice(0, 300),
        locked: false,
        variation: 0,
        items: [],
      }));
  if (!edited) {
    let n = 0;
    for (const channel of channels)
      for (let i = 0; i < (b[channel] ?? 0); i++) {
        const date = order[n++]!;
        weeks[Math.floor(dates.indexOf(date) / 7)]!.items.push({
          channel,
          date,
          locked: false,
        });
      }
  }
  if (regen !== undefined) {
    const w = weeks[regen]!;
    requireInput(!w.locked, "Unlock this goal before regenerating.");
    w.variation++;
    const angle = [
      "Discuss preparation for",
      "Explain how to request",
      "Address questions about",
    ][w.variation % 3];
    w.goal = (
      angle +
      " " +
      source.value +
      " for " +
      b.audience +
      " - " +
      b.goal +
      (source.audit[regen] ? ". Also fix: " + source.audit[regen] : "")
    ).slice(0, 300);
  }
  const items = weeks.flatMap((w) => w.items);
  for (const c of channels)
    requireInput(
      items.filter((i) => i.channel === c).length === (b[c] ?? 0),
      "Deliverable counts changed. Recompile the brief.",
    );
  requireInput(
    new Set(items.map((i) => i.date)).size === total,
    "Move overlapping dates to separate days.",
  );
  weeks.forEach((w, i) => {
    requireInput(w.items.length <= b.frequency, "Weekly frequency exceeded.");
    for (const item of w.items)
      requireInput(
        dates.slice(i * 7, i * 7 + 7).includes(item.date) &&
          !blocked.includes(item.date),
        "Choose a date inside its week and outside blackouts.",
      );
  });
  return planSchema.parse({
    mode: "draft_only",
    sourceId: source.id,
    service: source.value,
    revision: source.revision,
    url: source.url,
    audit: source.audit,
    credits: total,
    weeks,
  });
}
const intent = z.strictObject({
  goal: z.string(),
  start: z.string(),
  time: z.string(),
  cta: z.string(),
  WordPress: z.int(),
  Facebook: z.int(),
  Instagram: z.int(),
  LinkedIn: z.int(),
  GoogleBusiness: z.int(),
  Threads: z.int(),
  Pinterest: z.int(),
});
export async function interpret(
  command: string,
  send: (repair: boolean) => Promise<string>,
) {
  parseCommand(command);
  for (const repair of [false, true]) {
    const raw = await send(repair);
    try {
      const { GoogleBusiness, ...rest } = intent.parse(JSON.parse(raw));
      return { ...rest, "Google Business": GoogleBusiness };
    } catch {
      /* one schema repair */
    }
  }
  throw new Correction(
    "Invalid model JSON. Revise the command or use manual fields.",
  );
}
export async function openaiIntent(command: string, key: string) {
  let tokens = 0,
    cost = 0;
  const fields = await interpret(command, async (repair) => {
    const r = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        reasoning,
        store: false,
        max_output_tokens: 400,
        instructions:
          "Extract draft counts per channel, goal, YYYY-MM-DD start, HH:mm local time and CTA path. Missing fields use empty string or zero. Never invent facts. " +
          (repair ? "Correct the JSON schema." : ""),
        input: command,
        text: {
          format: {
            type: "json_schema",
            name: "brief",
            strict: true,
            schema: z.toJSONSchema(intent, { target: "draft-7" }),
          },
        },
      }),
    });
    if (!r.ok) throw new Correction("Model unavailable. Use manual fields.");
    const data = await r.json();
    const { input_tokens, output_tokens } = data.usage;
    tokens += input_tokens + output_tokens;
    cost += modelCost(input_tokens, output_tokens);
    return (
      data.output?.find((x: { type: string }) => x.type === "message")
        ?.content?.[0]?.text ?? ""
    );
  });
  return { fields, tokens, cost };
}
