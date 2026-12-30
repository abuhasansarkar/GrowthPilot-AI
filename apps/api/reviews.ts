import { JsonBody, inputSchema } from "./api-body";
import { ApiBody } from "@nestjs/swagger";

import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  Header,
  StreamableFile,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { simulate, profile } from "./social-demo";
import {
  boundNetwork,
  networkIds,
  networks,
  type Network,
} from "../../packages/contracts/demo";
import { frozen } from "../../packages/providers/release";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  asOwner,
  connected,
  connection,
  graphic,
  Held,
  preparePage,
} from "../../packages/db/delivery";
import { reviewData } from "../../packages/db/planner";
import { pending } from "../../packages/contracts/calendar";
import {
  post as sendPage,
  recheckReceipt,
  FacebookError,
} from "../../packages/providers/facebook";
import { principal } from "./identity";
import { member, scoped, audit, parse } from "./workspaces";
import { settings } from "../../packages/providers";
import {
  connectInput,
  auth,
  submit,
  decision,
  unresolved,
  reconcile,
  stale,
  accepts,
  type Auth,
  type Entry,
  type Review,
  type Delivery,
} from "../../packages/contracts/review";
import {
  catalog,
  inspectPost,
  deliver,
  denied,
  simulated,
  transport,
  demoSite,
  explain,
  stagingBlock,
  WpError,
} from "../../packages/providers/wordpress";
import {
  dropSite,
  ownSites,
  revoked,
  saveSite,
  siteReady,
  siteState,
  siteTarget,
  siteTransport,
} from "../../packages/db/wordpress";
import { limits } from "./limits";
import { pack } from "../../packages/contracts/studio";
import type { Snapshot } from "../../packages/contracts/planner";
type Tx = Prisma.TransactionClient;
async function conflict<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Held) throw new ConflictException(e.message);
    throw e;
  }
}
const staging = (id: string) =>
  !settings().DEMO_ENABLED && process.env.WP_STAGING_WORKSPACE === id
    ? (process.env.WP_STAGING_ORIGIN ?? "")
    : "";
function destination(id: string, a: Auth) {
  const site =
    a.mode === "demo" && settings().DEMO_ENABLED
      ? demoSite
      : a.mode === "staging"
        ? staging(id)
        : "";
  if (!site) throw new ForbiddenException("Staging is not configured.");
  return site;
}
function event(
  actor: string,
  action: string,
  text = "",
  parent: string | null = null,
): Entry {
  return {
    id: randomUUID(),
    actor,
    action,
    text,
    parent,
    at: new Date().toISOString(),
  };
}
async function getRow(tx: Tx, workspace_id: string, id: string) {
  const row = await tx.reviews.findFirst({ where: { id, workspace_id } });
  if (!row) throw new NotFoundException();
  return row as unknown as Review;
}
async function unscheduled(tx: Tx, workspace_id: string, review_id: string) {
  if (
    await tx.publications.count({
      where: { workspace_id, review_id, status: { in: pending } },
    })
  )
    throw new ConflictException(
      "This item is scheduled. Cancel its schedule before sending manually.",
    );
}
const verifyFacebookRequest = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
});
const facebookRequest = z.strictObject({
  id: z.uuid(),
  version: z.int(),
  page: z.string(),
});
const approveAllRequest = z.strictObject({
  items: z
    .array(z.strictObject({ id: z.uuid(), version: z.int() }))
    .min(1)
    .max(30),
});
const inspectRequest = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
  auth,
});
@Controller("v1/workspaces/:wid/reviews")
export class Reviews {
  @Get()
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      const m = await member(tx, actor, id);
      if (m.role === "viewer") throw new ForbiddenException();
      const reviewers =
        m.role === "owner"
          ? await tx.memberships.findMany({
              where: { workspace_id: id, role: { in: ["owner", "reviewer"] } },
              select: { id: true, user: { select: { email: true } } },
            })
          : [];
      const accounts: Partial<
        Record<Network, Awaited<ReturnType<typeof profile>>>
      > = {};
      if (m.role === "owner" && settings().DEMO_ENABLED)
        for (const n of networkIds)
          accounts[n] = await profile(tx, id, actor.id, n);
      return {
        role: m.role,
        membership: m.id,
        reviewers: reviewers.map((x) => ({ id: x.id, email: x.user.email })),
        ...accounts,
        demo: settings().DEMO_ENABLED,
        staging: m.role === "owner" ? staging(id) : "",
        stagingPublish: !stagingBlock("publish"),
        ...(m.role === "owner" && !settings().DEMO_ENABLED
          ? {
              wordpress: {
                ready: siteReady(),
                live: settings().LIVE_PUBLISH_ENABLED,
                sites: await ownSites(tx, id),
                connection: await siteState(tx, id),
              },
            }
          : {}),
        rows: (
          await tx.reviews.findMany({
            where: { workspace_id: id },
            include: { publications: { select: { status: true } } },
            orderBy: { updated_at: "desc" },
          })
        ).map(({ publications, ...r }) => ({ ...r, schedule: publications })),
      };
    });
  }
  @Get(":rid/image")
  @Header("Cache-Control", "private, no-store")
  async image(
    @Req() req: Request,
    @Param("wid") id: string,
    @Param("rid") rid: string,
  ) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      await member(tx, actor, id);
      const r = await getRow(tx, id, parse(z.uuid(), rid));
      const png = await conflict(() => graphic(tx, id, r));
      if (!png) throw new NotFoundException();
      return new StreamableFile(png, { type: "image/png" });
    });
  }
  @Post(networkIds.flatMap((n) => [n, n + "/revoke"]))
  @ApiBody({
    description:
      "Use the matching network action. Revocation paths require the revoke action.",
    schema: { anyOf: networkIds.map((id) => inputSchema(networks[id].action)) },
  })
  async channelDemo(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    if (req.path.endsWith("/revoke"))
      parse(
        z.strictObject({
          action: z.literal("revoke"),
          revision: z.int().positive(),
        }),
        raw,
      );
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      return simulate(
        tx,
        id,
        actor,
        raw,
        networkIds.find((n) => req.path.toLowerCase().split("/").includes(n))!,
      );
    });
  }
  @Post("connect")
  @JsonBody(connectInput)
  async connect(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      { site: wanted, ...a } = parse(connectInput, raw);
    const own = await scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      return ownSites(tx, id);
    });
    if (a.mode === "site") {
      if (!siteReady())
        throw new ForbiddenException("This server cannot keep logins yet.");
      if (!wanted || !own.includes(wanted))
        throw new ForbiddenException("Verify this website in Brand Hub first.");
      await limits("wp:" + actor.id);
    }
    const site = a.mode === "site" ? wanted! : destination(id, a);
    let found;
    try {
      found = await catalog(
        site,
        a.mode === "demo" ? simulated() : transport(site, a),
      );
    } catch (e) {
      throw new BadRequestException(explain(e));
    }
    if (a.mode === "site")
      await scoped(actor, id, async (tx) => {
        if ((await member(tx, actor, id)).role !== "owner")
          throw new ForbiddenException();
        await saveSite(tx, id, actor.id, found, {
          user: a.user,
          password: a.password,
        });
        await audit(tx, actor, id, "wordpress_connect", new URL(site).hostname);
      });
    return found;
  }
  // Deletes the saved login here. The Application Password stays in WordPress.
  @Post("wordpress/disconnect")
  async disconnect(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      await dropSite(tx, id, "Disconnected");
      await audit(tx, actor, id, "wordpress_disconnect");
      return { ok: true };
    });
  }
  @Post("submit")
  @JsonBody(submit)
  async start(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(submit, raw);
    await scoped(actor, workspace_id, (tx) => member(tx, actor, workspace_id));
    // Editors propose to the connected Page. Only the owner can deliver to it.
    const { page, own } = await asOwner(workspace_id, async (tx, owner) => ({
      page: await connected(tx, workspace_id, owner.id),
      own: await siteTarget(tx, workspace_id),
    }));
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (
        !["owner", "editor"].includes(m.role) ||
        (m.role !== "owner" && (input.reviewer || input.target))
      )
        throw new ForbiddenException();
      const last =
        m.role === "editor"
          ? ((await tx.reviews.findFirst({
              where: {
                workspace_id,
                campaign_id: input.campaign,
                slot: input.slot,
              },
              orderBy: { revision: "desc" },
            })) as unknown as Review | null)
          : null;
      const preferred =
        input.reviewer ??
        last?.reviewer ??
        (m.role === "editor"
          ? (
              await tx.workspace_settings.findUnique({
                where: { workspace_id },
              })
            )?.default_reviewer
          : undefined);
      const seat = (where: object) =>
        tx.memberships.findFirst({ where: { workspace_id, ...where } });
      const reviewer =
        (preferred &&
          (await seat({
            id: preferred,
            role: { in: ["owner", "reviewer"] },
          }))) ||
        (input.reviewer ? null : await seat({ role: "owner" }));
      if (!reviewer)
        throw new BadRequestException("Select a current reviewer.");
      const where = { workspace_id, campaign_id: input.campaign };
      const version = await tx.studio_versions.findFirst({
        where,
        orderBy: { revision: "desc" },
        include: { campaigns: true },
      });
      if (
        !version ||
        version.revision !== input.revision ||
        version.campaign_revision !== version.campaigns.revision
      )
        throw new ConflictException("Refresh Studio before submitting.");
      const campaign = version.campaigns.snapshot as Snapshot;
      const item = pack.parse(version.snapshot).items[input.slot];
      if (!item || campaign.cancelled) throw new BadRequestException();
      const target =
        input.target ??
        last?.snapshot.target ??
        (m.role === "editor" && item.channel === "WordPress" ? own : null);
      if (
        target &&
        (item.channel !== "WordPress" ||
          !target.site ||
          !(
            target.site === staging(workspace_id) ||
            target.site === own?.site ||
            (target.site === demoSite && settings().DEMO_ENABLED)
          ))
      )
        throw new ForbiddenException();
      let facebook;
      if (input.facebook) {
        if (m.role !== "owner" || item.channel !== "Facebook" || target)
          throw new ForbiddenException();
        const page = input.facebook;
        const account = await conflict(() =>
          connection(tx, workspace_id, actor.id, page),
        );
        if (!account.simulated && new URL(item.cta).hostname.endsWith(".test"))
          throw new ConflictException(
            "Use a verified public CTA for live delivery.",
          );
        facebook = {
          id: account.id,
          name: account.name,
          simulated: account.simulated,
        };
      }
      if (m.role === "editor" && item.channel === "Facebook")
        facebook =
          page?.simulated || !new URL(item.cta).hostname.endsWith(".test")
            ? (page ?? undefined)
            : undefined;
      let article = facebook ? last?.snapshot.article : undefined;
      if (input.article !== undefined) {
        const linked = pack.parse(version.snapshot).items[input.article];
        if (!facebook || linked?.channel !== "WordPress")
          throw new BadRequestException("Choose a WordPress article to link.");
        article = { slot: input.article, title: linked.title };
      }
      const demo = boundNetwork(input);
      for (const n of networkIds) {
        if (input[n] === undefined) continue;
        if (
          m.role !== "owner" ||
          !settings().DEMO_ENABLED ||
          item.channel !== networks[n].channel
        )
          throw new ForbiddenException();
        const account = await profile(tx, workspace_id, actor.id, n);
        if (!account.connected || account.handle !== input[n])
          throw new ConflictException(
            "Select the connected " + networks[n].channel + " demo account.",
          );
      }
      const { snapshot, hash } = reviewData(version, input.slot, campaign, {
        linkedin: input.linkedin,
        instagram: input.instagram,
        google: input.google,
        threads: input.threads,
        pinterest: input.pinterest,
        target,
        facebook,
        article,
      });
      const problem = demo && networks[demo].problem(snapshot.item);
      if (problem) throw new BadRequestException(problem);
      const key = { ...where, revision: version.revision, slot: input.slot };
      if (await tx.reviews.findFirst({ where: key }))
        throw new ConflictException(
          "Already submitted. Save a new Studio revision to resubmit.",
        );
      return tx.reviews.create({
        data: {
          ...key,
          reviewer: reviewer.id,
          snapshot,
          hash,
          history: [event(actor.id, "submitted")],
        },
        select: { id: true },
      });
    });
  }
  @Post("facebook/verify")
  @JsonBody(verifyFacebookRequest)
  async verifyFacebook(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(verifyFacebookRequest, raw);
    const load = async (tx: Tx) => {
      if ((await member(tx, actor, id)).role !== "owner" || frozen(id))
        throw new ForbiddenException();
      const r = await getRow(tx, id, input.id),
        page = r.snapshot.facebook,
        receipt = r.delivery?.receipt;
      if (
        !page ||
        !receipt ||
        r.version !== input.version ||
        r.delivery?.status !== "published"
      )
        throw new ConflictException(
          "Refresh and choose a published Facebook post with a receipt.",
        );
      const account = await conflict(() =>
        connection(tx, id, actor.id, page, true),
      );
      return { r, page, receipt, account };
    };
    const first = await scoped(actor, id, load);
    const verified = await recheckReceipt(
      first.account,
      first.page,
      first.receipt,
    ).catch((e) => {
      throw new ConflictException(
        e instanceof FacebookError
          ? e.message
          : "The post could not be checked. Your receipt is unchanged.",
      );
    });
    return scoped(actor, id, async (tx) => {
      const { r, receipt } = await load(tx);
      if (receipt.remoteId !== verified.remoteId || r.hash !== first.r.hash)
        throw new ConflictException("Receipt changed. Refresh the queue.");
      const action = verified.simulated
        ? "simulated_receipt_checked"
        : "facebook_receipt_checked";
      await tx.reviews.update({
        where: { id: r.id },
        data: {
          delivery: { ...r.delivery!, receipt: verified },
          version: { increment: 1 },
          updated_at: new Date(),
          history: [...r.history, event(actor.id, action, verified.remoteId)],
        },
      });
      await tx.publications.updateMany({
        where: { workspace_id: id, review_id: r.id, status: "confirmed" },
        data: { receipt: verified },
      });
      await audit(tx, actor, id, action, r.id);
      return verified;
    });
  }
  @Post("facebook")
  @JsonBody(facebookRequest)
  async facebook(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(facebookRequest, raw);
    const job = await scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const r = await getRow(tx, id, input.id);
      const { item, facebook } = r.snapshot;
      if (
        !facebook ||
        input.page !== facebook.id ||
        item.channel !== "Facebook" ||
        r.state !== "approved"
      )
        throw new ConflictException(
          "Wrong account or missing Facebook approval.",
        );
      if (r.delivery?.receipt) return { receipt: r.delivery.receipt };
      if (
        r.version !== input.version ||
        (r.delivery && r.delivery.status !== "paused")
      )
        throw new ConflictException(
          "Already attempted. Refresh and reconcile before resending.",
        );
      await unscheduled(tx, id, r.id);
      if (frozen(id)) throw new ForbiddenException("Outbound paused.");
      const ready = await conflict(() => preparePage(tx, id, actor.id, r));
      if (!ready)
        throw new ConflictException(
          "The linked WordPress article is not published yet.",
        );
      await tx.reviews.update({
        where: { id: r.id },
        data: {
          version: { increment: 1 },
          updated_at: new Date(),
          delivery: { status: "sending" },
          history: [...r.history, event(actor.id, "facebook_send")],
        },
      });
      return ready;
    });
    if (job.receipt) return job.receipt;
    let delivery: Delivery;
    try {
      const receipt = await sendPage(
        job.account!,
        job.facebook!,
        job.item!,
        job.png,
      );
      delivery = { status: "published", receipt };
    } catch (e) {
      const reason =
        e instanceof FacebookError
          ? e.message
          : "Unknown outcome. Check the Page before any further action.";
      delivery = {
        status: reason.startsWith("Unknown") ? "uncertain" : "paused",
        reason,
      };
    }
    await scoped(actor, id, async (tx) => {
      const r = await getRow(tx, id, input.id);
      await tx.reviews.update({
        where: { id: r.id },
        data: {
          ...(accepts(r, input.version + 1) ? { delivery } : {}),
          updated_at: new Date(),
          version: { increment: 1 },
          history: [
            ...r.history,
            event(
              actor.id,
              delivery.receipt?.simulated
                ? "simulated_receipt"
                : "facebook_" + delivery.status,
              delivery.reason ?? delivery.receipt?.remoteId,
            ),
          ],
        },
      });
    });
    return delivery.receipt ?? { reason: delivery.reason };
  }
  @Post("batch")
  @JsonBody(approveAllRequest)
  async approveAll(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const { items } = parse(approveAllRequest, raw);
    return scoped(actor, id, async (tx) => {
      const m = await member(tx, actor, id);
      if (!["owner", "reviewer"].includes(m.role))
        throw new ForbiddenException();
      // One changed item rejects the whole batch.
      for (const input of items) {
        const r = await getRow(tx, id, input.id);
        if (r.reviewer !== m.id) throw new ForbiddenException();
        if (
          r.version !== input.version ||
          r.state !== "in_review" ||
          unresolved(r.history).length
        )
          throw new ConflictException(
            "An item changed or has open comments. Refresh before approving.",
          );
        await tx.reviews.update({
          where: { id: r.id },
          data: {
            state: "approved",
            version: { increment: 1 },
            updated_at: new Date(),
            history: [...r.history, event(actor.id, "approve", "Batch")],
          },
        });
        await audit(tx, actor, id, "review_approve", r.id);
      }
      return { ok: true };
    });
  }
  @Post("wordpress/inspect")
  @JsonBody(inspectRequest)
  async inspect(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(inspectRequest, raw);
    const load = async (tx: Tx) => {
      if ((await member(tx, actor, id)).role !== "owner" || frozen(id))
        throw new ForbiddenException();
      const row = await getRow(tx, id, input.id),
        target = row.snapshot.target,
        remote = row.delivery?.remote;
      if (
        !target ||
        !remote ||
        row.version !== input.version ||
        !["conflict", "uncertain"].includes(row.delivery?.status ?? "")
      )
        throw new ConflictException(
          "Select an unresolved WordPress post with a saved ID. Refresh the queue.",
        );
      const a = input.auth;
      if (a.mode !== "site" && target.site !== destination(id, a))
        throw new ForbiddenException("Destination mismatch.");
      if (a.mode === "site" && target.site === demoSite)
        throw new ForbiddenException();
      const call =
        a.mode === "site"
          ? await conflict(() => siteTransport(tx, id, actor.id, target))
          : a.mode === "demo"
            ? simulated(row.snapshot.item, target, remote)
            : transport(target.site, a);
      return { row, target, remote, call };
    };
    const { row, target, remote, call } = await scoped(actor, id, load);
    let checked: Awaited<ReturnType<typeof inspectPost>>;
    try {
      checked = await inspectPost(call, target, row.snapshot.item, remote);
    } catch (e) {
      throw new ConflictException(
        e instanceof WpError
          ? e.message
          : "Could not verify this post. Check WordPress before proceeding.",
      );
    }
    return scoped(actor, id, async (tx) => {
      const current = await load(tx);
      if (current.remote.id !== remote.id || current.row.hash !== row.hash)
        throw new ConflictException("Review changed. Refresh the queue.");
      const live = checked.status === "published";
      const reason = live
        ? "Verified the published WordPress post."
        : "Verified the unchanged WordPress draft. Publishing still requires your approval.";
      const action = live
        ? "wordpress_verified_published"
        : "wordpress_verified_draft";
      await tx.reviews.update({
        where: { id: row.id },
        data: {
          delivery: { ...checked, reason },
          version: { increment: 1 },
          updated_at: new Date(),
          history: [...row.history, event(actor.id, action, reason)],
        },
      });
      const schedule = await tx.publications.findFirst({
        where: {
          workspace_id: id,
          review_id: row.id,
          status: { in: ["uncertain", "blocked"] },
        },
      });
      if (schedule) {
        await tx.publications.update({
          where: { id: schedule.id },
          data: {
            status: live ? "confirmed" : "blocked",
            reason,
            attempt: null,
            revision: { increment: 1 },
            updated_at: new Date(),
            history: [
              ...(schedule.history as Prisma.InputJsonArray),
              { action, at: new Date().toISOString(), text: reason },
            ],
          },
        });
        await tx.outbox.updateMany({
          where: { publication_id: schedule.id, workspace_id: id },
          data: { state: "done", lease_until: null, lease_token: null },
        });
      }
      await audit(tx, actor, id, action, row.id);
      return { status: checked.status };
    });
  }
  @Post("reconcile")
  @JsonBody(reconcile)
  async reconcile(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(reconcile, raw);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const r = await getRow(tx, id, input.id);
      const release = input.outcome === "release";
      // An article without a recorded post may be retried once the owner has looked.
      const missing =
        input.outcome === "not_sent" &&
        r.snapshot.target &&
        !r.delivery?.remote &&
        ["uncertain", "conflict"].includes(r.delivery?.status ?? "");
      if (
        r.version !== input.version ||
        (release
          ? !stale(r.delivery, r.updated_at)
          : !missing &&
            (!r.snapshot.facebook || r.delivery?.status !== "uncertain"))
      )
        throw new ConflictException(
          "Delivery is still running or already reconciled. Refresh the queue.",
        );
      const delivery: Delivery = {
        ...(r.delivery?.remote ? { remote: r.delivery.remote } : {}),
        ...(release
          ? {
              status: "uncertain",
              reason:
                "Delivery was interrupted. Inspect the destination before any further action.",
            }
          : input.outcome === "sent"
            ? {
                status: "published",
                reason:
                  "Owner confirmed by manual inspection. No provider receipt.",
              }
            : {
                status: "paused",
                reason: missing
                  ? "Owner confirmed there is no draft in WordPress."
                  : "Owner confirmed the post is not on the Page.",
              }),
      };
      await tx.reviews.update({
        where: { id: r.id },
        data: {
          delivery,
          version: { increment: 1 },
          updated_at: new Date(),
          history: [
            ...r.history,
            event(actor.id, "reconcile_" + input.outcome, delivery.reason),
          ],
        },
      });
      const active = { workspace_id: id, review_id: r.id };
      const scheduled = await tx.publications.findFirst({
        where: { ...active, status: { in: ["sending", "uncertain"] } },
      });
      if (scheduled) {
        await tx.publications.update({
          where: { id: scheduled.id },
          data: {
            status: release
              ? "uncertain"
              : input.outcome === "sent"
                ? "resolved"
                : "blocked",
            reason: delivery.reason,
            attempt: null,
            revision: { increment: 1 },
            updated_at: new Date(),
            history: [
              ...(scheduled.history as Prisma.InputJsonArray),
              {
                at: new Date().toISOString(),
                action: "reconcile_" + input.outcome,
                text: delivery.reason ?? "",
              },
            ],
          },
        });
        await tx.outbox.update({
          where: { publication_id: scheduled.id },
          data: { state: "done", lease_token: null },
        });
      }
      await audit(tx, actor, id, "reconcile_" + input.outcome, r.id);
      return { ok: true };
    });
  }
  @Post()
  @JsonBody(decision)
  async act(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(decision, raw),
      op = input.action;
    const task = await scoped(actor, id, async (tx) => {
      const m = await member(tx, actor, id),
        r = await getRow(tx, id, input.id);
      const owner = m.role === "owner",
        assigned = r.reviewer === m.id && (owner || m.role === "reviewer");
      if (
        r.version !== input.version ||
        r.delivery?.status === "sending" ||
        r.delivery?.status === "published" ||
        !["in_review", "approved"].includes(r.state)
      )
        throw new ConflictException(
          "Review changed or closed. Refresh the queue.",
        );
      const note = event(actor.id, op, input.text, input.parent);
      const history = [...r.history, note];
      const update = {
        history,
        version: { increment: 1 },
        updated_at: new Date(),
      };
      if (op === "draft" || op === "publish") {
        if (frozen(id)) throw new ForbiddenException("Outbound paused.");
        if (
          !owner ||
          !input.auth ||
          r.state !== "approved" ||
          !r.snapshot.target ||
          unresolved(r.history).length
        )
          throw new ForbiddenException();
        await unscheduled(tx, id, r.id);
        const target = r.snapshot.target,
          saved = input.auth.mode === "site";
        const site = saved ? target.site : destination(id, input.auth);
        if (site !== target.site || (saved && site === demoSite))
          throw new ForbiddenException("Destination mismatch.");
        const own = saved
          ? await conflict(() => siteTransport(tx, id, actor.id, target))
          : undefined;
        const blocked = input.auth.mode === "staging" && stagingBlock(op);
        if (blocked) throw new ForbiddenException(blocked);
        if (
          !(await tx.memberships.count({
            where: {
              workspace_id: id,
              id: r.reviewer,
              role: { in: ["owner", "reviewer"] },
            },
          }))
        )
          throw new ConflictException(
            "Reviewer access changed. Obtain a new approval.",
          );
        if (
          input.auth.mode !== "demo" &&
          new URL(r.snapshot.item.source).hostname.endsWith(".test")
        )
          throw new ConflictException("Use verified live source URLs.");
        const remote = r.delivery?.remote;
        if (
          (op === "publish") !== !!remote ||
          (r.delivery && !["draft", "paused"].includes(r.delivery.status))
        )
          throw new ConflictException(
            "Inspect the existing delivery before retrying.",
          );
        if (
          await tx.reviews.count({
            where: {
              workspace_id: id,
              campaign_id: r.campaign_id,
              slot: r.slot,
              id: { not: r.id },
              OR: [
                { delivery: { path: ["status"], not: "paused" } },
                { delivery: { path: ["remote", "id"], gt: 0 } },
              ],
            },
          })
        )
          throw new ConflictException(
            "An earlier version has a delivery. Reconcile before resending.",
          );
        const source = r.snapshot.item;
        if (
          !(await tx.brand_facts.count({
            where: {
              workspace_id: id,
              id: source.claimSourceMap.service,
              state: "approved",
              revision: source.sourceVersion,
            },
          }))
        )
          throw new ConflictException(
            "Service approval changed. Rebuild the campaign.",
          );
        const png =
          op === "draft" ? await conflict(() => graphic(tx, id, r)) : undefined;
        await tx.reviews.update({
          where: { id: r.id },
          data: { ...update, delivery: { ...r.delivery, status: "sending" } },
        });
        return {
          r,
          site,
          remote,
          png,
          a: input.auth,
          target,
          own,
        };
      }
      let state = r.state;
      if (op === "comment" || op === "resolve") {
        if (!owner && m.role !== "editor" && !assigned)
          throw new ForbiddenException();
        if (
          r.state !== "in_review" ||
          (op === "comment" && !input.text) ||
          (op === "resolve" && !input.parent) ||
          (input.parent &&
            !unresolved(r.history).some((e) => e.id === input.parent))
        )
          throw new ConflictException("Choose an open comment thread.");
      } else if (op === "revoke") {
        if (r.state !== "approved" || (!owner && !assigned))
          throw new ForbiddenException();
        state = "revoked";
      } else {
        if (!assigned || r.state !== "in_review")
          throw new ForbiddenException(
            "Only the assigned reviewer can decide.",
          );
        if (op === "approve" && unresolved(r.history).length)
          throw new ConflictException("Resolve all comments first.");
        state =
          op === "approve"
            ? "approved"
            : op === "reject"
              ? "rejected"
              : "changes_requested";
      }
      await tx.reviews.update({
        where: { id: r.id },
        data: { ...update, state },
      });
      await audit(tx, actor, id, "review_" + op, r.id);
    });
    if (!task) return { ok: true };
    const { r, site, remote, png, a, target, own } = task;
    let delivery: Delivery;
    try {
      const call =
        a.mode === "demo"
          ? simulated(
              r.snapshot.item,
              target,
              remote,
              parseInt(r.id.slice(0, 7), 16) + 1,
            )
          : (own ?? transport(site, a));
      const result = await deliver(call, target, r.snapshot.item, remote, png);
      delivery = { status: remote ? "published" : "draft", remote: result };
    } catch (e) {
      delivery = {
        ...(remote ? { remote } : {}),
        status: e instanceof WpError ? e.status : "uncertain",
        reason:
          e instanceof WpError
            ? e.message
            : "Unknown outcome. Inspect WordPress. Automatic retry blocked.",
      };
    }
    return scoped(actor, id, async (tx) => {
      if (own && delivery.reason === denied) await dropSite(tx, id, revoked);
      const current = await getRow(tx, id, r.id);
      await tx.reviews.update({
        where: { id: r.id },
        data: {
          ...(accepts(current, input.version + 1) ? { delivery } : {}),
          version: { increment: 1 },
          updated_at: new Date(),
          history: [
            ...current.history,
            event(actor.id, delivery.status, delivery.reason),
          ],
        },
      });
      return { ok: true };
    });
  }
}
