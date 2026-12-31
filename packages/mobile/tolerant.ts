import { z } from "zod";
// An installed app is older than the server it talks to. It has to accept a new
// field or a new state, while a missing or wrong field still fails.
const known = new WeakMap<z.ZodType, z.ZodType>();
const all = (shape: Record<string, z.ZodType>) =>
  Object.fromEntries(
    Object.entries(shape).map(([name, s]) => [name, relax(s)]),
  );
function relax(s: z.ZodType): z.ZodType {
  const seen = known.get(s);
  if (seen) return seen;
  const next = change(s);
  known.set(s, next);
  return next;
}
function change(s: z.ZodType): z.ZodType {
  if (s instanceof z.ZodObject)
    return z.object(all(s.shape as Record<string, z.ZodType>));
  if (s instanceof z.ZodEnum) return z.string();
  if (s instanceof z.ZodArray) return z.array(relax(s.element as z.ZodType));
  if (s instanceof z.ZodNullable)
    return relax(s.unwrap() as z.ZodType).nullable();
  if (s instanceof z.ZodOptional)
    return relax(s.unwrap() as z.ZodType).optional();
  if (s instanceof z.ZodRecord)
    return z.record(z.string(), relax(s.valueType as z.ZodType));
  return s;
}
export const tolerant = <T>(schema: z.ZodType<T>) =>
  relax(schema) as z.ZodType<T>;
