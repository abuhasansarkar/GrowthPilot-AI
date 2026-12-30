import type { Request, Response, NextFunction } from "express";
import { errorArea } from "../../packages/providers/ops-metrics";
import { redis } from "./limits";
export function monitor(req: Request, res: Response, next: NextFunction) {
  res.once("finish", () => {
    // Aggregate only. No request paths, tokens, bodies or identities.
    const key = "ops:minute:" + Math.floor(Date.now() / 60000);
    const metrics = redis.multi().hincrby(key, "requests", 1).expire(key, 420);
    if (res.statusCode >= 500) {
      metrics.hincrby(key, "errors", 1);
      metrics.hincrby(key, "errors:" + errorArea(req.path), 1);
    }
    if (
      req.path.startsWith("/api/auth/") &&
      [400, 401, 403, 429].includes(res.statusCode)
    )
      metrics.hincrby(key, "auth", 1);
    void metrics.exec().catch(() => undefined);
  });
  next();
}
