import { z } from "zod";
// Who the business is for, what people would do without it and why they choose it.
const part = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use one line.");
export const position = z.strictObject({
  who: part(120),
  need: part(160),
  what: part(120),
  instead: part(120),
  difference: part(200),
  // Approved facts of the Brand Hub that show the difference.
  proof: z
    .array(z.uuid())
    .max(3)
    .refine((v) => new Set(v).size === v.length),
});
export type Position = z.infer<typeof position>;
const bare = (v: string) => v.trim().replace(/[.!?\s]+$/, "");
export const statement = (p: Omit<Position, "proof">, business: string) =>
  `For ${bare(p.who)} who ${bare(p.need)}, ${business} is ${bare(p.what)}. Unlike ${bare(p.instead)}, ${bare(p.difference)}.`;
const claim =
  /[$€£]?\p{N}[\p{N}.,]*%?|discount|guarantee\w*|certif\w*|cheapest|best in|award\w*|top.rated|fully insured|licensed|free\b|money.back|half.off|testimon\w*|voted|clinically|proven|number one|#1/giu;
// A number, price or superlative needs an approved brand fact that contains it.
export function unproven(texts: string[], facts: string[]) {
  const plain = (v: string[]) => v.join("\n").normalize("NFKC").toLowerCase();
  const known = plain(facts);
  return [...new Set(plain(texts).match(claim) ?? [])].filter(
    (c) => !known.includes(c),
  );
}
const common = new Set(
  "about after again always because before being between could every first might never other people should since their there these thing things those through under until where which while without would".split(
    " ",
  ),
);
// True when a text uses at least one telling word of the difference.
export function carries(text: string, difference: string) {
  const words = (v: string) =>
    v
      .normalize("NFKC")
      .toLowerCase()
      .match(/\p{L}{5,}/gu) ?? [];
  const wanted = words(difference).filter((w) => !common.has(w));
  const used = new Set(words(text));
  return !wanted.length || wanted.some((w) => used.has(w));
}
export const positionView = z.strictObject({
  revision: z.int().nonnegative(),
  content: position.nullable(),
  statement: z.string().nullable(),
  // The chosen facts that are still approved.
  proof: z.array(z.string()),
  // Chosen facts that somebody rejected or removed since.
  lost: z.int().nonnegative(),
  // What the owner can choose from.
  facts: z.array(z.strictObject({ id: z.uuid(), value: z.string() })),
});
export type PositionView = z.infer<typeof positionView>;
