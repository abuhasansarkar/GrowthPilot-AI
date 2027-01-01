import { Redis } from "ioredis";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import { settings } from "../../packages/providers";
export const redis = new Redis(settings().REDIS_URL, {
  enableOfflineQueue: false,
  commandTimeout: 750,
  connectTimeout: 1000,
});
redis.on("error", () => {});
// For pages that only read. Without Redis they miss a passing notice and
// nothing else, so they stay open. A write never uses this.
export const recall = (key: string) => redis.get(key).catch(() => null);
export const limits = (actor: string) => throttle("reauth:" + actor, 5);
// Counts attempts, per minute if nothing else is given. Without Redis the
// request is refused.
export async function throttle(key: string, max: number, seconds = 60) {
  const attempts = await redis
    .eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      key,
      seconds,
    )
    .catch(() => null);
  if (typeof attempts !== "number")
    throw new ServiceUnavailableException(
      key.startsWith("reauth:")
        ? "Reauthentication unavailable"
        : "Temporarily unavailable. Try again shortly.",
    );
  if (attempts > max)
    throw new HttpException("Wait a minute before trying again", 429);
}
