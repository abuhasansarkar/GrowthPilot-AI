import { Redis } from "ioredis";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import { settings } from "../../packages/providers";
export const redis = new Redis(settings().REDIS_URL, {
  enableOfflineQueue: false,
  commandTimeout: 750,
  connectTimeout: 1000,
});
redis.on("error", () => {});
export async function limits(actor: string) {
  const attempts = await redis
    .eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1,
      "reauth:" + actor,
    )
    .catch(() => null);
  if (typeof attempts !== "number")
    throw new ServiceUnavailableException("Reauthentication unavailable");
  if (attempts > 5)
    throw new HttpException("Wait a minute before trying again", 429);
}
