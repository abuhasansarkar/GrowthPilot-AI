import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Request } from "express";
import {
  assist,
  type Result,
  type Assist,
} from "../../packages/contracts/engine";
import { Correction, type Snapshot } from "../../packages/contracts/planner";
import { pack } from "../../packages/contracts/studio";
import { checkSource } from "../../packages/db/planner";
import { frozen } from "../../packages/providers/release";
import {
  generateSuggestion,
  localSuggestion,
  checkSuggestion,
  evidence,
  inputForModel,
  model,
  promptVersion,
  recommendation,
  quality,
  optimize,
  type Grounding,
} from "../../packages/providers/engine";
import { position, statement } from "../../packages/contracts/positioning";
import { principal, type Actor } from "./identity";
import { audit, member, scoped, parse } from "./workspaces";
import { redis } from "./limits";
import { dailyCap, reserveExtraction } from "./budget";

export const modelEnabled = (id: string) =>
  process.env.MARKETING_AI_LIVE === "true" &&
  !!process.env.OPENAI_API_KEY?.trim() &&
  dailyCap() > 0 &&
  !frozen(id);

async function load(actor: Actor, workspace_id: string, id: string, a: Assist) {
  return scoped(actor, workspace_id, async (tx) => {
    const role = (await member(tx, actor, workspace_id)).role;
    if (
      !["owner", "editor"].includes(role) ||
      (a.mode === "model" && (role !== "owner" || !modelEnabled(workspace_id)))
    )
      throw new ForbiddenException();
    const row = await tx.campaigns.findFirst({ where: { workspace_id, id } });
    if (!row) throw new NotFoundException();
    const campaign = row.snapshot as Snapshot;
    if (row.revision !== a.revision || campaign.cancelled || !campaign.plan)
      throw new ConflictException("Open a current, compiled plan first.");
    try {
      await checkSource(tx, workspace_id, campaign);
    } catch {
      throw new ConflictException(
        "Verify the service and contact page in Brand Hub, then rebuild this plan.",
      );
    }
    const facts = await tx.brand_facts.findMany({
      where: {
        workspace_id,
        state: "approved",
        field: { in: ["tone", "forbidden", "audience", "location"] },
      },
      orderBy: [{ locked: "desc" }, { updated_at: "desc" }, { id: "asc" }],
      select: { field: true, value: true },
    });
    const { locale, name } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspace_id },
      select: { locale: true, name: true },
    });
    const chosen = await tx.positions.findUnique({ where: { workspace_id } });
    const own = chosen && position.parse(chosen.content);
    const g: Grounding = {
      campaign,
      locale,
      voice:
        facts.find((f) => f.field === "tone")?.value || "Clear and helpful",
      brandAudience: facts.find((f) => f.field === "audience")?.value,
      location: facts.find((f) => f.field === "location")?.value,
      position: own
        ? { statement: statement(own, name), difference: own.difference }
        : undefined,
      forbidden: facts
        .filter((f) => f.field === "forbidden")
        .map((f) => f.value),
      clicks: 0,
      leads: 0,
    };
    if (a.task.kind === "copy") {
      const latest = await tx.studio_versions.findFirst({
        where: { workspace_id, campaign_id: id },
        orderBy: { revision: "desc" },
      });
      if (
        !latest ||
        latest.campaign_revision !== row.revision ||
        latest.revision !== a.task.version
      )
        throw new ConflictException(
          "The draft changed. Reload Content Studio.",
        );
      g.pack = pack.parse(latest.snapshot);
    }
    const now = Date.now(),
      period = 28 * 86400000;
    const counts = async (end: number) => {
      const values = { clicks: 0, leads: 0 };
      const stats = await tx.conversion_events.groupBy({
        by: ["type"],
        where: {
          workspace_id,
          simulated: false,
          occurred_at: {
            gte: new Date(end - period),
            lt: new Date(end),
          },
          tracking_links: { campaign_id: id },
        },
        _count: true,
      });
      for (const s of stats) {
        if (s.type === "click") values.clicks = s._count;
        if (s.type === "form_success") values.leads = s._count;
      }
      return values;
    };
    return {
      ...g,
      ...(await counts(now)),
      previous: await counts(now - period),
    };
  });
}
export async function assistCampaign(
  req: Request,
  wid: string,
  campaign: string,
  raw: unknown,
): Promise<Result> {
  const actor = await principal(req),
    a = parse(assist, raw),
    id = parse(z.uuid(), campaign);
  const started = Date.now();
  const first = await load(actor, wid, id, a);
  const fingerprint = (g: Grounding) =>
    createHash("sha256")
      .update(
        JSON.stringify([
          wid,
          id,
          promptVersion,
          model,
          a,
          evidence(g, a),
          g.campaign.plan?.revision,
        ]),
      )
      .digest("hex");
  let key: string;
  try {
    key = fingerprint(first);
  } catch {
    throw new BadRequestException("Select an existing draft.");
  }
  const cache = "assist:" + wid + ":" + key,
    lock = cache + ":running",
    nonce = randomUUID();
  let cached = false,
    held = false,
    tokens = 0,
    cost = 0,
    success = false;
  try {
    let suggestion: unknown;
    if (a.mode === "local") suggestion = localSuggestion(first, a);
    else {
      const input = inputForModel(evidence(first, a));
      held = (await redis.set(lock, nonce, "EX", 60, "NX")) === "OK";
      if (!held)
        throw new ConflictException(
          "This suggestion is already being prepared.",
        );
      const previous = await redis.get(cache);
      if (previous) {
        cached = true;
        suggestion = JSON.parse(previous);
      } else {
        await reserveExtraction(wid);
        if (!modelEnabled(wid)) throw new ForbiddenException();
        const received = await generateSuggestion(
          a.task.kind,
          input,
          process.env.OPENAI_API_KEY!,
        );
        tokens = received.tokens;
        cost = received.cost;
        suggestion = received.raw;
      }
    }
    // Recheck role, campaign and source after the external call, outside the original transaction.
    const g = a.mode === "model" ? await load(actor, wid, id, a) : first;
    if (fingerprint(g) !== key)
      throw new ConflictException(
        "Your brand or campaign changed. Refresh and try again.",
      );
    const result = checkSuggestion(suggestion, g, a);
    if (held && !cached)
      await redis.set(cache, JSON.stringify(suggestion), "EX", 3600);
    success = true;
    return {
      result,
      memory: {
        service: g.campaign.plan!.service,
        audience: g.campaign.brief.audience,
        brandAudience: g.brandAudience,
        location: g.location,
        position: g.position?.statement,
        rules: g.forbidden.length,
      },
      source: g.campaign.plan!.url,
      voice: g.voice,
      measurement:
        recommendation(g) +
        (g.previous
          ? " Previous 28 days · " +
            g.previous.clicks +
            " clicks · " +
            g.previous.leads +
            " submissions."
          : ""),
      experiment: optimize(g, a),
      quality: quality(result, g, a),
      mode: a.mode,
      cached,
    };
  } catch (e) {
    if (
      e instanceof ConflictException ||
      e instanceof ForbiddenException ||
      e instanceof NotFoundException
    )
      throw e;
    if (e instanceof Correction) throw new BadRequestException(e.message);
    throw new ServiceUnavailableException(
      "No usable suggestion was returned. Your saved work is unchanged.",
    );
  } finally {
    if (held)
      await redis
        .eval(
          "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
          1,
          lock,
          nonce,
        )
        .catch(() => undefined);
    await scoped(actor, wid, async (tx) => {
      await member(tx, actor, wid);
      await audit(
        tx,
        actor,
        wid,
        "campaign_assistant",
        JSON.stringify({
          version: promptVersion,
          model: a.mode === "model" ? model : "local",
          task: a.task.kind,
          key,
          success,
          cached,
          tokens,
          cost,
          ms: Date.now() - started,
        }),
      );
    });
  }
}
