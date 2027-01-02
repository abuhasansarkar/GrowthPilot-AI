import { z } from "zod";
export const assist = z.strictObject({
  revision: z.int().positive(),
  mode: z.enum(["local", "model"]),
  focus: z.enum(["educate", "enquiries", "compare"]),
  optimize: z.boolean().optional(),
  turns: z
    .array(
      z.strictObject({
        request: z.string().trim().min(1).max(320),
        previous: z.string().max(750),
      }),
    )
    .max(3)
    .optional(),
  task: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("strategy") }),
    z.strictObject({
      kind: z.literal("copy"),
      version: z.int().positive(),
      slot: z.int().min(0).max(27),
      from: z.int().min(0).max(27).optional(),
    }),
  ]),
});
export type Assist = z.infer<typeof assist>;
export const strategy = z.strictObject({
  goals: z.array(z.string().trim().min(1).max(300)).length(4),
  rationale: z.string().trim().min(1).max(500),
});
export const writing = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(160),
  excerpt: z.string().trim().min(1).max(300),
  outline: z.array(z.string().trim().min(1).max(120)).max(6),
  paragraphs: z.array(z.string().trim().min(1).max(1200)).min(1).max(10),
});
export type Result = {
  result:
    | ({ kind: "strategy" } & z.infer<typeof strategy>)
    | ({ kind: "copy" } & z.infer<typeof writing>);
  memory: {
    service: string;
    audience: string;
    brandAudience?: string;
    location?: string;
    position?: string;
    rules: number;
  };
  source: string;
  voice: string;
  measurement: string;
  experiment: { focus: Assist["focus"]; reason: string };
  quality: { summary: string; warnings: string[] };
  mode: Assist["mode"];
  cached: boolean;
};
