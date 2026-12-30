import { z } from "zod";
import { tracked } from "./insights";
import { channels, type Snapshot } from "./planner";
const line = z.string().trim().min(1).max(300);
export const graphic = z.strictObject({
  photo: z.uuid(),
  logo: z.uuid().nullable(),
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  alt: line,
  x: z.int().min(0).max(100),
  y: z.int().min(0).max(100),
  zoom: z.number().min(1).max(3),
  layout: z.enum(["wide", "square", "tall"]),
});
export type Graphic = z.infer<typeof graphic>;
// Width and height in pixels.
export const sizes: Record<Graphic["layout"], [number, number]> = {
  wide: [1200, 630],
  square: [1080, 1080],
  tall: [1000, 1500],
};
export const limits = {
  WordPress: 12000,
  Facebook: 2000,
  Instagram: 2200,
  LinkedIn: 3000,
  "Google Business": 1500,
  Threads: 500,
  Pinterest: 800,
};
export const item = z.strictObject({
  channel: z.enum(channels),
  date: z.iso.date(),
  title: line.max(100),
  description: line.max(160),
  excerpt: line,
  slug: line.regex(/^[a-z0-9-]+$/),
  outline: z.array(line).max(6),
  blocks: z.strictObject({
    type: z.literal("doc"),
    content: z
      .array(
        z.strictObject({
          type: z.literal("paragraph"),
          content: z
            .array(
              z.strictObject({
                type: z.literal("text"),
                text: z.string().trim().min(1).max(12000),
              }),
            )
            .length(1),
        }),
      )
      .min(1)
      .max(32),
  }),
  claimSourceMap: z.strictObject({ service: z.uuid() }),
  sourceVersion: z.int(),
  assetIds: z.array(z.uuid()).max(2),
  cta: z.string(),
  source: z.string(),
  warnings: z.array(line),
  graphic: graphic.nullable(),
  language: z.enum(["English", "Spanish"]),
  tone: z.enum(["Helpful", "Direct"]),
  variation: z.int().min(0),
  short: z.boolean(),
});
export type Item = z.infer<typeof item>;
export const pack = z.strictObject({
  items: z.array(item).min(1).max(28),
  tags: z.string().max(200),
  folder: z.string().max(80),
  ideas: z.string().max(2000),
});
export type Pack = z.infer<typeof pack>;
export type Version = {
  revision: number;
  campaign_revision: number;
  created_at: string;
  snapshot: Pack;
};
export type Studio = {
  marketingAI?: boolean;
  campaign: Snapshot;
  revision: number;
  versions: Version[];
  name: string;
};
export const write = z.strictObject({
  revision: z.int().nonnegative(),
  campaignRevision: z.int(),
  snapshot: pack.optional(),
});
export function blocks(text: string): Item["blocks"] {
  return {
    type: "doc",
    content: text
      .split(/\n\s*\n/)
      .filter((s) => s.trim())
      .map((text) => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      })),
  };
}
export const body = (v: Item) =>
  v.blocks.content.map((p) => p.content[0]!.text).join("\n\n");
// Google Business and Pinterest have a separate link field.
export const linkApart = (channel: Item["channel"]) =>
  channel === "Google Business" || channel === "Pinterest";
export const lengthOf = (v: Item) =>
  v.channel === "Threads"
    ? threadsLength(body(v) + "\n\n" + withTracking(v.cta))
    : Array.from(body(v) + (linkApart(v.channel) ? "" : "\n\n" + v.cta)).length;
// Threads counts an emoji as its UTF-8 bytes. Its limit is short, so a draft
// also reserves room for the tracking that submission adds to the link.
const segments = new Intl.Segmenter("en", { granularity: "grapheme" });
const threadsLength = (text: string) =>
  [...segments.segment(text)].reduce(
    (n, { segment: s }) =>
      n +
      (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s)
        ? new TextEncoder().encode(s).length
        : Array.from(s).length),
    0,
  );
const withTracking = (cta: string) =>
  !URL.canParse(cta) || new URL(cta).searchParams.has("utm_content")
    ? cta
    : tracked(cta, {
        utm_source: "threads",
        utm_medium: "social",
        utm_campaign: "gp-00000000",
        utm_content: "0".repeat(16),
      });
export function generate(s: Snapshot, index: number, previous?: Item): Item {
  const p = s.plan!;
  const slot = p.weeks.flatMap((w) => w.items)[index]!;
  const article = slot.channel === "WordPress";
  const variation = previous?.variation ?? 0;
  const language = previous?.language ?? "English",
    tone = previous?.tone ?? "Helpful",
    short = previous?.short ?? false;
  const es = language === "Spanish";
  const service =
    es && p.service.toLowerCase() === "driveway cleaning"
      ? "Limpieza de entradas"
      : p.service;
  const topics = es
    ? [
        "Prepara tu consulta",
        "Define el alcance",
        "Una foto útil",
        "Preguntas antes de reservar",
        "Planifica el acceso",
        "Revisa los detalles",
      ]
    : [
        "Prepare your enquiry",
        "Define the scope",
        "A useful photo",
        "Questions before booking",
        "Plan for access",
        "Review the details",
      ];
  const tips = es
    ? [
        "Describe el espacio y el resultado que buscas. Indica qué zonas necesitan atención.",
        "Aclara qué zonas deben incluirse y cuáles se deben evitar. Pide que se confirme el alcance por escrito.",
        "Toma una foto general y otra de los detalles. Evita incluir personas o datos privados.",
        "Pregunta qué preparación se necesita y qué incluye el servicio antes de elegir una fecha.",
        "Indica si hay puertas, vehículos o zonas de acceso limitado. Pregunta qué debe quedar libre.",
        "Comprueba que el presupuesto refleje tu solicitud. Aclara cualquier duda antes de confirmar.",
      ]
    : [
        "Describe the area and the result you have in mind. Point out any spots that need special attention.",
        "Mark the boundaries of the work. List what should be included and what should be left alone, then ask for the scope in writing.",
        "Take an overview photo and a closer view of the area in question. Keep faces, addresses and personal details out of the frame.",
        "Before choosing a date, ask what preparation is needed and which tasks the service covers.",
        "Mention gates, parked vehicles or restricted access. Ask which areas should be clear before work begins.",
        "Read the proposed scope alongside your original request. Ask about any gaps before confirming a booking.",
      ];
  if (p.service.toLowerCase() === "driveway cleaning") {
    tips.splice(
      0,
      6,
      ...(es
        ? [
            "Describe la entrada y su superficie. Indica si hay hormigon, adoquines o grava y menciona cualquier zona que te preocupe.",
            "Marca hasta donde llega la entrada. Aclara si quieres incluir la acera, el borde y el camino hasta la puerta.",
            "Fotografia la entrada desde la calle y toma otra imagen de las manchas. Evita mostrar matriculas o caras.",
            "Pregunta como se evaluan las manchas de aceite y que resultado es razonable para tu superficie.",
            "Comprueba donde puedes aparcar mientras se trabaja. Menciona las puertas, el acceso al garaje y las plantas cercanas.",
            "Revisa si el presupuesto incluye los bordes y el camino peatonal. Pregunta cuando podras volver a aparcar.",
          ]
        : [
            "Start at the street and walk up to the garage. Is the surface concrete, gravel or paving stone? Note any cracks or loose edges so you can ask how they should be handled.",
            "Where should the cleaning stop? A photo with a line across the driveway can make it clear whether the public sidewalk, apron and path to the front door belong in the quote.",
            "Photograph the whole driveway from the street, then take a closer shot of any stains. Keep faces, house numbers and registration plates out of the frame.",
            "Oil marks near the garage? Ask how the surface will be assessed and what outcome is realistic before you choose a date.",
            "Think about access before booking. Where can you park while the driveway is in use? Mention gates, garage access and nearby planting.",
            "Check the quote against your photo. Are the edges and walkway included? Ask when you can park on the driveway again.",
          ]),
    );
  }
  const n = (index + variation) % tips.length;
  const outline = [0, 1, 2].map((k) => topics[(n + k) % tips.length]!);
  const title = (service + " — " + outline[0]).slice(0, 100);
  const intro =
    tone === "Direct"
      ? (es ? "Solicita un presupuesto para " : "Request a quote for ") +
        service +
        "."
      : (es ? "¿Estás pensando en " : "Thinking about ") + service + "?";
  const paragraphs = article
    ? [
        intro,
        ...outline.map((h, k) => h + "\n" + tips[(n + k) % tips.length]),
        es
          ? "Envía tus preguntas junto con la solicitud de presupuesto."
          : "Send your questions with the quote request so the details are in one place.",
      ]
    : [(slot.channel === "Instagram" ? "✦ " : "") + intro, tips[n]!];
  const description = (intro + " " + tips[n]).slice(0, 160);
  const draft: Item = {
    channel: slot.channel,
    date: slot.date,
    title,
    slug:
      title
        .normalize("NFD")
        .toLowerCase()
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "service",
    description,
    excerpt: description,
    outline: article ? outline : [],
    blocks: blocks(
      (short
        ? paragraphs
            .slice(0, 2)
            .map((t) => t.split(". ")[0] + (t.includes(". ") ? "." : ""))
        : paragraphs
      ).join("\n\n"),
    ),
    claimSourceMap: { service: p.sourceId },
    sourceVersion: p.revision,
    assetIds: previous?.assetIds ?? [],
    cta: new URL(s.brief.cta, p.url).href,
    source: p.url,
    warnings: ["Draft only. Check advice and source details before use."],
    graphic: previous?.graphic ?? null,
    language,
    tone,
    short,
    variation,
  };
  // A long service name can fill a Threads post. Keep only the tip then.
  return slot.channel === "Threads" && lengthOf(draft) > limits.Threads
    ? { ...draft, blocks: blocks(tips[n]!) }
    : draft;
}
export function validatePack(data: Pack, s: Snapshot) {
  if (data.items.length !== s.plan!.weeks.flatMap((w) => w.items).length)
    return "Keep every planned item.";
  for (const [i, v] of data.items.entries()) {
    const expected = generate(s, i);
    if (
      v.channel !== expected.channel ||
      v.date !== expected.date ||
      v.cta !== expected.cta ||
      v.source !== expected.source ||
      v.sourceVersion !== expected.sourceVersion ||
      v.claimSourceMap.service !== expected.claimSourceMap.service
    )
      return "Source or schedule changed.";
    if (lengthOf(v) > limits[v.channel]) return "Shorten the selected draft.";
    const text = [
      v.title,
      v.slug,
      v.description,
      v.excerpt,
      ...v.outline,
      body(v),
      v.graphic?.alt,
    ]
      .join(" ")
      .normalize("NFKC")
      .toLowerCase()
      .replaceAll(s.plan!.service.toLowerCase(), "");
    if (
      /\p{N}|[%$€£<>]|https?:|www\.|discount|percent|guarantee|certif|cheapest|best in|award|rated|fully insured|free of charge|special offer|sale price|save money|descuento|garantiz|gratis|oferta|rebaja|testimon|licensed|we (?:are|have|offer|serve)|money.back|half.off|sale today|complimentary|voted|our team|our company|our service|we use|we provide|customers love|satisfaction|years of experience|\]\(/iu.test(
        text,
      )
    )
      return "Remove unverified claims, promotions, numbers or external links.";
    const ids = v.graphic
      ? [v.graphic.photo, ...(v.graphic.logo ? [v.graphic.logo] : [])]
      : [];
    if (JSON.stringify(ids) !== JSON.stringify(v.assetIds))
      return "Check image rights and asset selection.";
  }
  return "";
}
