import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { photoChannels, photoPost } from "../packages/contracts/photo-post";
import { defaultDays, type Snapshot } from "../packages/contracts/planner";
import { blocks, generate, validatePack } from "../packages/contracts/studio";
import {
  seasonNames,
  seasonOf,
  tradeOf,
  trades,
  withService,
} from "../packages/contracts/trades";
import { beforeAfter, renderGraphic } from "../packages/providers/graphics";
import { compile } from "../packages/providers/planner";
const id = "00000000-0000-4000-8000-000000000001";
const service = "Driveway cleaning";
const plan = (channel: (typeof photoChannels)[number]): Snapshot => {
  const brief = {
    command: "Show a finished job.",
    goal: "Photo",
    audience: "Homeowners",
    source: id,
    start: "2030-01-07",
    timezone: "UTC",
    time: "10:00",
    cta: "/quote",
    budget: 1,
    frequency: 1,
    blackouts: "",
    days: defaultDays,
    WordPress: 0,
    Facebook: 0,
    Instagram: 0,
    [channel]: 1,
  };
  const empty = { goal: "Photo", locked: false, variation: 0, items: [] };
  return {
    brief,
    cancelled: false,
    trace: { fingerprint: "", version: "", ms: 0, tokens: 0, cost: 0 },
    plan: compile(
      brief,
      [
        {
          id,
          value: service,
          revision: 1,
          url: "https://harbor.test/driveways",
          audit: [],
        },
      ],
      ["/quote"],
      [
        { ...empty, items: [{ channel, date: brief.start, locked: false }] },
        empty,
        empty,
        empty,
      ],
    ),
  };
};
describe("ideas for finished jobs", () => {
  const all = Object.entries(trades).flatMap(([trade, t]) =>
    [...t.captions, ...t.seasons].map((c) => ({ trade, ...c })),
  );
  it.each(all)("$trade: $title passes the claim check", (idea) => {
    const title = withService(idea.title, service),
      text = withService(idea.text, service);
    expect(title.length).toBeLessThanOrEqual(100);
    expect(title + text).not.toContain("{");
    for (const channel of photoChannels) {
      const s = plan(channel);
      const item = { ...generate(s, 0), title, blocks: blocks(text) };
      expect(
        validatePack({ items: [item], tags: "", folder: "", ideas: "" }, s),
        channel,
      ).toBe("");
    }
  });
  it("finds the trade from the service", () => {
    for (const [text, trade] of [
      ["Driveway cleaning", "exterior"],
      ["Gutter repair", "roofing"],
      ["Office cleaning", "cleaning"],
      ["AC installation", "hvac"],
      ["Backpack sale", "general"],
      ["", "general"],
    ])
      expect(tradeOf(text!), text).toBe(trade);
  });
  it("puts December into winter", () => {
    expect(
      [12, 1, 2, 3, 6, 9, 11].map((m) => seasonNames[seasonOf(m)]),
    ).toEqual([
      "winter",
      "winter",
      "winter",
      "spring",
      "summer",
      "autumn",
      "autumn",
    ]);
  });
});
it("needs the right to use the photo and each channel once", () => {
  const post = {
    source: id,
    cta: "/quote",
    channels: ["Facebook"],
    date: "2030-01-07",
    time: "10:00",
    title: "A job",
    text: "A finished job.",
    alt: "A driveway",
    rights: true,
  };
  expect(photoPost.safeParse(post).success).toBe(true);
  for (const part of [
    { rights: false },
    { channels: [] },
    { channels: ["Facebook", "Facebook"] },
    { channels: ["WordPress"] },
    { date: "2030-02-30" },
    { time: "25:00" },
    { alt: " " },
  ])
    expect(photoPost.safeParse({ ...post, ...part }).success).toBe(false);
});
it("puts two photos side by side and labels them without a font", async () => {
  const photo = (background: string, width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background } })
      .jpeg()
      .toBuffer();
  const image = await beforeAfter(
    await photo("#a02020", 1200, 900),
    await photo("#2040a0", 700, 1500),
  );
  const { data, info } = await sharp(image)
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([1800, 1620]);
  const near = (x: number, y: number, color: number[]) =>
    color.every(
      (v, i) =>
        Math.abs(v - data[(y * info.width + x) * info.channels + i]!) < 12,
    );
  expect(near(300, 400, [160, 32, 32])).toBe(true);
  expect(near(1500, 400, [32, 64, 160])).toBe(true);
  expect(near(900, 400, [255, 255, 255])).toBe(true);
  // White strokes of the labels on a dark plate.
  for (const left of [36, 942]) {
    let white = 0;
    for (let x = left; x < left + 380; x++)
      for (let y = 1456; y < 1584; y++)
        if (near(x, y, [255, 255, 255])) white++;
    expect(white).toBeGreaterThan(1500);
  }
  // The square post shows the whole picture, labels included.
  const post = await sharp(
    await renderGraphic(
      {
        photo: id,
        logo: null,
        color: "#127263",
        alt: "x",
        x: 50,
        y: 50,
        zoom: 1,
        layout: "square",
      },
      image,
    ),
  ).metadata();
  expect([post.width, post.height]).toEqual([1080, 1080]);
});
