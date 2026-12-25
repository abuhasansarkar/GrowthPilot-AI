import { ForbiddenException } from "@nestjs/common";
import { redis } from "./limits";
import { budgetAlert } from "../../packages/providers/release";
// Reserve two estimated US cents for the full bounded extraction, including a repair.
// Keep the reservation on ambiguous failures. Never assume the provider didn't charge.
const cents = 2;
export function dailyCap() {
  const cap = Number(process.env.AI_DAILY_CENTS);
  return Number.isSafeInteger(cap) && cap >= cents ? cap : 0;
}
export async function reserveExtraction(
  id: string,
  cap = dailyCap(),
  scope = "planner",
) {
  const date = new Date().toISOString().slice(0, 10);
  const used = await redis.eval(
    `
 local calls=tonumber(redis.call('GET',KEYS[1]) or '0')
 local spent=tonumber(redis.call('GET',KEYS[2]) or '0')
 if calls>=5 or spent+tonumber(ARGV[1])>tonumber(ARGV[2]) then return -1 end
 redis.call('INCR',KEYS[1])
 redis.call('EXPIRE',KEYS[1],172800)
 redis.call('INCRBY',KEYS[2],ARGV[1])
 redis.call('EXPIRE',KEYS[2],172800)
 return spent+tonumber(ARGV[1])`,
    2,
    scope + ":quota:" + id + ":" + date,
    scope + ":reserved:" + date,
    cents,
    cap,
  );
  if (typeof used !== "number" || used < 0)
    throw new ForbiddenException(
      "Daily model budget reached. Use local parsing.",
    );
  const level = budgetAlert(used, cap);
  if (level !== "normal")
    console.warn(JSON.stringify({ event: "daily_ai_budget", level }));
  return used;
}
