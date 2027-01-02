import { deliveryGuidance } from "../packages/contracts/preflight";
import { it, expect, vi, afterEach } from "vitest";
import {
  compareTopics,
  intent,
  opportunities,
} from "../packages/contracts/research";
it("compares unique, bounded observations against headings without the generated suffix", () => {
  const rows = compareTopics(
    "Driveway cleaning\nDRIVEWAY CLEANING!\nPatio maintenance\nDriveway pricing\n" +
      "a".repeat(161),
    [
      {
        query: "Driveway cleaning pricing and FAQs",
        source: "https://local.test/",
      },
    ],
  );
  expect(rows.map((x) => x.status)).toEqual([
    "Potential gap",
    "Partial overlap",
    "Covered terms",
  ]);
  expect(rows[1]?.intent).toBe("Purchase");
  expect(compareTopics("কিভাবে পরিষ্কার করবেন", [])[0]?.status).toBe(
    "No headings to compare",
  );
  expect(intent("কিভাবে পরিষ্কার করবেন")).toBe("Learning");
});
it("only prioritizes supported opportunities when data is fresh", () => {
  const r = {
    key: "cost",
    clicks: 1,
    ctr: 0.01,
    impressions: 100,
    position: 8,
  };
  const rows = [
    r,
    { ...r, impressions: 99 },
    { ...r, position: 21 },
    { ...r, position: null },
    { ...r, position: 12, impressions: 250, key: "how to" },
    { ...r, ctr: 0.02 },
  ];
  expect(opportunities(rows, true)).toEqual([]);
  expect(opportunities(rows, false).map((x) => x.key)).toEqual([
    "how to",
    "cost",
  ]);
});
import { randomUUID } from "node:crypto";
import { compile } from "../packages/providers/planner";
import { generate } from "../packages/contracts/studio";
import { assist, type Assist } from "../packages/contracts/engine";
import {
  checkSuggestion,
  quality,
  optimize,
  evidence,
  generateSuggestion,
  inputForModel,
  localSuggestion,
  recommendation,
  type Grounding,
} from "../packages/providers/engine";
it("applies follow-ups in order, preserves locks and rejects unsupported local edits", () => {
  const g = arrange();
  g.campaign.plan!.weeks[1]!.locked = true;
  const revised = {
    ...plan,
    turns: [
      { request: "Help buyers compare", previous: "First" },
      { request: "আরও ছোট করো", previous: "Second" },
    ],
  };
  const out = localSuggestion(g, revised);
  expect(out.goals?.[0]).toBe("Introduce ways to assess Driveway cleaning.");
  expect(out.goals?.[1]).toBe(g.campaign.plan!.weeks[1]!.goal);
  expect(() =>
    localSuggestion(g, {
      ...plan,
      turns: [{ request: "send email", previous: "" }],
    }),
  ).toThrow(/Local edits/);
  expect(
    assist.safeParse({ ...plan, turns: [...revised.turns, ...revised.turns] })
      .success,
  ).toBe(false);
});
it("includes brand context but refuses personal details in earlier revisions", () => {
  const g = { ...arrange(), brandAudience: "New buyers", location: "Midlands" };
  expect(evidence(g, plan)).toMatchObject({
    audience: "Homeowners",
    brandAudience: g.brandAudience,
    location: g.location,
  });
  expect(() =>
    inputForModel(
      evidence(g, {
        ...plan,
        turns: [{ request: "Contact owner@example.test", previous: "" }],
      }),
    ),
  ).toThrow();
});
it("gives the model the positioning and flags a draft without it", () => {
  const g = {
    ...arrange(),
    position: {
      statement: "For owners who care, Harbor Wash is a team.",
      difference: "the same two people protect the plants.",
    },
  };
  expect(evidence(g, plan)).toMatchObject({
    positioning: g.position.statement,
  });
  expect(evidence(arrange(), plan).positioning).toBeUndefined();
  const flags = (paragraphs: string[], ground = g) =>
    quality(
      {
        kind: "copy",
        title: "Driveways",
        description: "d",
        excerpt: "e",
        outline: [],
        paragraphs,
      },
      ground,
      copy,
    ).warnings.filter((w) => w.includes("sets you apart"));
  expect(flags(["Driveway cleaning. Ask for a quote."])).toEqual([
    "This draft does not say what sets you apart: the same two people protect the plants.",
  ]);
  expect(flags(["Driveway cleaning that spares your plants."])).toEqual([]);
  expect(
    flags(["Driveway cleaning."], { ...g, position: undefined } as never),
  ).toEqual([]);
});
it("compares periods only with enough traffic, never overrides manual focus", () => {
  const g = arrange(),
    a = { ...plan, optimize: true };
  g.previous = { clicks: 50, leads: 10 };
  g.clicks = 29;
  expect(optimize(g, a).focus).toBe("educate");
  g.clicks = 50;
  expect(optimize(g, plan).focus).toBe("educate");
  expect(optimize(g, a).focus).toBe("enquiries");
  expect(localSuggestion(g, a).goals?.[0]).toMatch(/Ask what/);
  g.leads = 7;
  expect(optimize(g, a).focus).toBe("compare");
  g.leads = 8;
  expect(optimize(g, a).focus).toBe("educate");
  expect(JSON.stringify(evidence(g, a))).not.toContain("clicks");
});
it("checks repeated copy, long sentences, action and service with channel length", () => {
  const g = arrange();
  const out = checkSuggestion(
    {
      ...localSuggestion(g, copy),
      paragraphs: ["word ".repeat(32), "word ".repeat(32)],
    },
    g,
    copy,
  );
  const checks = quality(out, g, copy);
  expect(checks.warnings).toHaveLength(4);
  expect(checks.summary).toMatch(/Facebook.*2000/);
});
it("shortens a two-paragraph social draft while keeping the chosen hook", () => {
  const g = arrange(),
    a = { ...copy, task: { kind: "copy" as const, version: 1, slot: 1 } };
  const previous = localSuggestion(g, a).paragraphs!.join("\n");
  const short = localSuggestion(g, {
    ...a,
    turns: [{ request: "Make it shorter", previous }],
  }).paragraphs!;
  expect(short.join("\n").length).toBeLessThan(previous.length);
  expect(short[0]).toMatch(/What would/);
});
it("prioritizes existing receipts and uncertain sends over new delivery advice", () => {
  const c = {
    bound: true,
    simulated: false,
    enabled: true,
    draftOnly: false,
    connected: false,
    overdue: false,
    approved: true,
    unresolved: 0,
  };
  expect(deliveryGuidance(c).step).toContain("connection");
  expect(deliveryGuidance({ ...c, status: "published" }).step).toContain(
    "receipt",
  );
  for (const status of ["conflict", "uncertain", "sending"] as const)
    expect(
      deliveryGuidance({ ...c, status, overdue: status === "sending" }).step,
    ).toContain("Do not retry");
  expect(
    deliveryGuidance({ ...c, connected: true, enabled: false }).step,
  ).toContain("disabled");
  expect(
    deliveryGuidance({ ...c, connected: true, draftOnly: true }).route,
  ).toBe("Draft only");
});
afterEach(() => {
  vi.unstubAllGlobals();
});
function arrange(): Grounding {
  const id = randomUUID(),
    brief = {
      command: "Plan drafts",
      goal: "New enquiries",
      audience: "Homeowners",
      source: id,
      start: "2030-01-07",
      timezone: "UTC",
      time: "10:00",
      cta: "/quote",
      budget: 8,
      frequency: 2,
      blackouts: "",
      WordPress: 1,
      Facebook: 1,
      Instagram: 0,
    };
  const campaign = {
    brief,
    plan: compile(
      brief,
      [
        {
          id,
          revision: 1,
          value: "Driveway cleaning",
          url: "https://harbor-wash.test/service",
          audit: [],
        },
      ],
      ["/quote"],
    ),
    cancelled: false,
    trace: { version: "v", cost: 0, tokens: 0, fingerprint: "", ms: 0 },
  };
  return {
    campaign,
    locale: "en-US",
    voice: "Friendly",
    forbidden: ["overnight"],
    clicks: 0,
    leads: 0,
    pack: {
      items: [generate(campaign, 0), generate(campaign, 1)],
      folder: "",
      tags: "",
      ideas: "",
    },
  };
}
const plan: Assist = {
  mode: "local",
  focus: "educate",
  revision: 1,
  task: { kind: "strategy" },
};
const copy: Assist = {
  ...plan,
  task: { kind: "copy", slot: 1, version: 1, from: 0 },
};
it("rejects injected fields, negative slots and unknown modes", () => {
  for (const invalid of [
    { ...plan, workspace: "other" },
    { ...copy, task: { kind: "copy", slot: -1, version: 1 } },
    { ...plan, mode: "send" },
  ])
    expect(assist.safeParse(invalid).success).toBe(false);
});
it("preserves locked weeks without touching the saved plan", () => {
  const g = arrange(),
    week = g.campaign.plan!.weeks[0]!;
  week.locked = true;
  const original = structuredClone(g);
  const result = checkSuggestion(
    {
      goals: ["Overwrite", "Second", "Third", "Fourth"],
      rationale: "Answer questions.",
    },
    g,
    plan,
  );
  expect(result.kind === "strategy" && result.goals[0]).toBe(week.goal);
  expect(g).toEqual(original);
  expect(() =>
    checkSuggestion({ goals: ["one"], rationale: "X" }, g, plan),
  ).toThrow();
});
it("keeps draft sources, channel and scheduling under server control", () => {
  const g = arrange();
  const data = evidence(g, copy);
  expect(data).toMatchObject({
    channel: "Facebook",
    sourceChannel: "WordPress",
    voice: "Friendly",
  });
  const output = localSuggestion(g, copy);
  expect(checkSuggestion(output, g, copy).kind).toBe("copy");
  expect(() =>
    checkSuggestion({ ...output, cta: "/another" }, g, copy),
  ).toThrow();
  for (const text of [
    "Save 50%",
    "Available overnight",
    "https://external.example",
    "a".repeat(2200),
  ])
    expect(() =>
      checkSuggestion({ ...output, paragraphs: [text] }, g, copy),
    ).toThrow();
});
it("omits raw commands and refuses sensitive content before provider calls", () => {
  const g = arrange();
  g.campaign.brief.command = "private command";
  expect(inputForModel(evidence(g, plan))).not.toContain("private command");
  g.voice = "Contact owner@example.test";
  expect(() => inputForModel(evidence(g, plan))).toThrow();
});
it("distinguishes absent data and clicks without conversions", () => {
  const g = arrange();
  expect(recommendation(g)).toMatch(/No attributed/);
  g.clicks = 4;
  expect(recommendation(g)).toContain("4 tracked");
  g.leads = 1;
  expect(recommendation(g)).toContain("1 attributed");
});
it("uses structured Responses with no tools or storage and counts usage", async () => {
  const send = vi.fn().mockResolvedValue(
    Response.json({
      status: "completed",
      usage: { input_tokens: 100, output_tokens: 20 },
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(localSuggestion(arrange(), plan)),
            },
          ],
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", send);
  const result = await generateSuggestion("strategy", "{}", "fixture");
  const payload = JSON.parse(send.mock.calls[0]![1].body);
  expect(payload).toMatchObject({
    // Thinking would use up the limit of the answer.
    model: "gpt-6-luna",
    reasoning: { effort: "none" },
    store: false,
    text: { format: { strict: true, type: "json_schema" } },
  });
  expect(payload.tools).toBeUndefined();
  expect(result.tokens).toBe(120);
  expect(result.cost).toBeCloseTo(0.00002, 8);
});
it("rejects timeout, refusal, incomplete output and upstream errors without retry", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 429 }))
    .mockResolvedValueOnce(Response.json({ status: "incomplete" }))
    .mockResolvedValueOnce(
      Response.json({
        status: "completed",
        output: [{ type: "message", content: [{ type: "refusal" }] }],
      }),
    )
    .mockRejectedValueOnce(new Error("timeout"));
  vi.stubGlobal("fetch", send);
  for (let i = 0; i < 4; i++)
    await expect(generateSuggestion("copy", "{}", "fixture")).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(4);
});
