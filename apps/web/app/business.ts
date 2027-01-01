import { plans } from "../../../packages/contracts/billing";
// What a visitor typed on the home page. It stays in this tab and fills in the
// form of the first workspace. Nothing is sent before that form is.
export type Business = { service: string; city: string };
const key = "growthpilot.start";
const short = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
export function keepBusiness(b: Business) {
  try {
    if (b.service.trim() || b.city.trim())
      sessionStorage.setItem(key, JSON.stringify(b));
    else sessionStorage.removeItem(key);
  } catch {
    // Without storage the visitor types it again. Everything else works.
  }
}
export function keptBusiness(): Business | null {
  try {
    const b = JSON.parse(sessionStorage.getItem(key) ?? "null") as Business;
    const kept = { service: short(b?.service, 140), city: short(b?.city, 80) };
    return kept.service || kept.city ? kept : null;
  } catch {
    return null;
  }
}
export const forgetBusiness = () => keepBusiness({ service: "", city: "" });
// "Driveway cleaning" becomes "driveway cleaning" inside a sentence. "HVAC repair" stays.
export const inside = (name: string) =>
  /^\p{Lu}(?!\p{Lu})/u.test(name)
    ? name[0]!.toLowerCase() + name.slice(1)
    : name;
// Plain arithmetic with the visitor's own number, and no promise.
export function jobPays(job: number) {
  const months = Math.floor((job * 100) / plans.solo.price);
  return months === 1
    ? "1 month"
    : months < 24
      ? months + " months"
      : "more than 2 years";
}
export function sayBusiness(text: string, b: Business) {
  const service = b.service.trim(),
    city = b.city.trim();
  const words: Record<string, string> = {
    Service: service.charAt(0).toUpperCase() + service.slice(1),
    service: inside(service),
    in: city && " in " + city,
  };
  return text.replace(/\{(Service|service|in)\}/g, (_, word) => words[word]!);
}
