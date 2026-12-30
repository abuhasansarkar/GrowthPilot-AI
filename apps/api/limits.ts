import { Redis } from "ioredis";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import { settings } from "../../packages/providers";
export const redis = new Redis(settings().REDIS_URL, {
  enableOfflineQueue: false,
  commandTimeout: 750,
  connectTimeout: 1000,
});
redis.on("error", () => {});
export const limits = (actor: string) => throttle("reauth:" + actor, 5);
// Counts attempts per minute. Without Redis the request is refused.
export async function throttle(key: string, max: number) {
  const attempts = await redis
    .eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1,
      key,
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
