// What a person pastes can hold characters that no database stores: a zero
// character from a PDF, or half of an emoji that another program cut. They are
// invisible, so they are removed instead of refusing the whole form.
const clean = (text: string) =>
  text.replace(/\0/g, "").replace(/\p{Cs}/gu, "\ufffd");
// The largest number in the counters of our records. Nothing has a higher one.
const highest = 2147483647;
export function tidy(value: unknown): unknown {
  if (typeof value === "string") return clean(value);
  if (Array.isArray(value)) return value.map(tidy);
  if (!value || typeof value !== "object") return value;
  const shape = Object.getPrototypeOf(value);
  if (shape !== null && shape !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      // Not a number, so the check of the form names this field.
      (key === "revision" || key === "version") && Number(v) > highest
        ? NaN
        : tidy(v),
    ]),
  );
}
