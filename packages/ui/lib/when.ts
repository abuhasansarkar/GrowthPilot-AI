// 2026-12 is read as December 2026.
export const monthName = (month: string) =>
  new Date(month + "-01T12:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
// Wall times such as 2030-01-16T10:00 already belong to the shown time zone.
export function when(value: string | Date, timezone?: string) {
  const local =
    typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value);
  const only = typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);
  const date = new Date(local ? value + "Z" : only ? value + "T00:00Z" : value);
  if (Number.isNaN(date.getTime())) return String(value);
  const timeZone = local || only ? "UTC" : timezone;
  const year = (d: Date) =>
    d.toLocaleDateString("en-US", { year: "numeric", timeZone });
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(year(date) === year(new Date()) ? {} : { year: "numeric" }),
    ...(only ? {} : { hour: "numeric", minute: "2-digit" }),
    timeZone,
  })
    .format(date)
    .replaceAll("\u202f", " ");
}
// The time alone, for the small cards of the calendar.
export const clock = (local: string) => when(local).split(", ").at(-1)!;
