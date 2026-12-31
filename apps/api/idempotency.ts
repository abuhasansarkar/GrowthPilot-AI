import {
  BadRequestException,
  type CallHandler,
  ConflictException,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  ServiceUnavailableException,
  StreamableFile,
} from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { Request, Response } from "express";
import { catchError, from, mergeMap, of, throwError } from "rxjs";
import { canReplay } from "../../packages/contracts/replay";
import { principal } from "./identity";
import { transaction } from "../../packages/db";
import { z } from "zod";
import { redis } from "./limits";
// A phone that loses its connection does not know whether a request arrived.
// It repeats the request with the same Idempotency-Key and gets the first answer.
const day = 86400,
  running = 180,
  largest = 200000;
type Kept = { body: string; scope: string } | { tooLarge: true };
// Keep the duplicate marker across sessions, but only release the original
// response to the same session and seat. Never execute a write again on a change.
async function scopeOf(
  req: Request,
  actor: Awaited<ReturnType<typeof principal>>,
) {
  const wid =
    req.params.wid ??
    (req.path.startsWith("/v1/workspaces/") ? req.params.id : undefined);
  const session = hash(actor.sessionId, String(!!actor.twoFactorEnabled));
  if (!wid || !z.uuid().safeParse(wid).success || typeof wid !== "string")
    return session;
  const seat = await transaction(actor.id, wid, (tx) =>
    tx.memberships.findUnique({
      where: { workspace_id_user_id: { workspace_id: wid, user_id: actor.id } },
      select: { id: true, role: true },
    }),
  );
  return hash(session, seat?.id ?? "", seat?.role ?? "");
}
const hash = (...parts: string[]) =>
  createHash("sha256").update(parts.join("\n")).digest("hex");
// Answers can name customers, so Redis holds them encrypted.
const secret = () =>
  Buffer.from(
    hkdfSync("sha256", process.env.SESSION_SECRET!, "", "kept-answers", 32),
  );
function seal(text: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", secret(), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
function open(text: string) {
  const b = Buffer.from(text, "base64"),
    d = createDecipheriv("aes-256-gcm", secret(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
const reach = <T>(call: Promise<T>) =>
  call.catch(() => {
    throw new ServiceUnavailableException(
      "Temporarily unavailable. Try again shortly.",
    );
  });
@Injectable()
export class Once implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp(),
      req = http.getRequest<Request & { rawBody?: Buffer }>(),
      key = req.get("idempotency-key");
    // A sign-in answer holds a token, so it is never kept.
    if (key === undefined || !canReplay(req.path, req.method))
      return next.handle();
    if (!/^[\w-]{16,100}$/.test(key))
      throw new BadRequestException({
        code: "invalid_idempotency_key",
        message: "Use 16 to 100 letters, digits, - or _ as Idempotency-Key.",
      });
    // Without a signed-in person the route itself answers or refuses.
    const actor = await principal(req).catch(() => null);
    if (!actor) return next.handle();
    const scope = await scopeOf(req, actor);
    const place = "once:" + hash(actor.id, req.method, req.originalUrl, key);
    // A form with a file gets a new boundary each time. Its key has to do.
    const print = req.is("multipart/form-data")
      ? "form"
      : hash(
          req.rawBody?.toString("base64") ?? "",
          ...(req.get("if-match") !== undefined ? [req.get("if-match")!] : []),
        );
    const mine = print + " " + randomBytes(8).toString("hex");
    if ((await reach(redis.set(place, mine, "EX", running, "NX"))) !== "OK") {
      const [first, , kept] = (await reach(redis.get(place)))?.split(" ") ?? [];
      if (first && first !== print)
        throw new ConflictException({
          code: "idempotency_mismatch",
          message: "This Idempotency-Key belongs to a different request.",
        });
      if (!kept)
        throw new ConflictException({
          code: "in_progress",
          retryable: true,
          message: "This request is still running. Try again shortly.",
        });
      const answer = JSON.parse(open(kept)) as Kept;
      if ("tooLarge" in answer || answer.scope !== scope)
        throw new ConflictException({
          code: "already_done",
          message: "This was already done. Reload to see the result.",
        });
      http.getResponse<Response>().setHeader("Idempotency-Replayed", "true");
      return of(JSON.parse(answer.body));
    }
    const finish = (value: string | null) =>
      redis
        .eval(
          "if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; if ARGV[2]=='' then return redis.call('DEL',KEYS[1]) end; redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]); return 1",
          1,
          place,
          mine,
          value ? mine + " " + value : "",
          day,
        )
        // The work is done. A lost record must not turn it into an error.
        .catch(() => null);
    return next.handle().pipe(
      mergeMap((answer: unknown) => {
        const body =
          answer instanceof StreamableFile
            ? ""
            : (JSON.stringify(answer) ?? "null");
        const kept: Kept =
          body && body.length <= largest ? { body, scope } : { tooLarge: true };
        return from(finish(seal(JSON.stringify(kept))).then(() => answer));
      }),
      // A failed request gives its key back, so it can be tried again.
      catchError((e: unknown) =>
        from(finish(null)).pipe(mergeMap(() => throwError(() => e))),
      ),
    );
  }
}
