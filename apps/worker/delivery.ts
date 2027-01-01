import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../../packages/db";
import {
  MissingOwner,
  asOwner,
  currentApproval,
  Held,
  preparePage,
  unopened,
} from "../../packages/db/delivery";
import {
  dropChannel,
  prepareChannel,
  reconnectText,
} from "../../packages/db/channels";
import { draw, drawForPost } from "../../packages/db/pictures";
import { photo } from "../../packages/providers/photo";
import { asPage } from "../../packages/contracts/channels";
import { backoff, maxAttempts } from "../../packages/contracts/calendar";
import { dropSite, reconnect, siteCms } from "../../packages/db/wordpress";
import {
  accepts,
  type Delivery,
  type Review,
} from "../../packages/contracts/review";
import { frozen } from "../../packages/providers/release";
import { settings } from "../../packages/providers";
import { channels } from "../../packages/providers/channels";
import { wordpressCms } from "../../packages/providers/cms";
import { opens } from "../../packages/providers/cms/base";
import { FacebookError, post } from "../../packages/providers/facebook";
import {
  denied,
  demoSite,
  simulated,
  WpError,
} from "../../packages/providers/wordpress";
type Tx = Prisma.TransactionClient;
const payload = z.strictObject({
  publication: z.uuid(),
  workspace: z.uuid(),
  token: z.uuid(),
});
export type Job = z.infer<typeof payload>;
// Longer than every bounded provider call in one delivery.
const lease = "3 minutes";
const window = 6 * 3600000;
export function claim(workspace?: string, limit = 20): Promise<Job[]> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.dispatcher','on',true)`;
    return tx.$queryRaw<Job[]>`
      UPDATE outbox SET state='leased',lease_token=gen_random_uuid(),lease_until=now()+${lease}::interval
      WHERE publication_id IN (SELECT publication_id FROM outbox
        WHERE ((state='ready' AND next_attempt<=now()) OR (state='leased' AND lease_until<now()))
        AND (${workspace ?? null}::uuid IS NULL OR workspace_id=${workspace ?? null}::uuid)
        ORDER BY next_attempt LIMIT ${limit} FOR UPDATE SKIP LOCKED)
      RETURNING publication_id AS publication,workspace_id AS workspace,lease_token AS token`;
  });
}
// Used when the queue refused the job, before any processing.
export async function unclaim(job: Job) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.dispatcher','on',true)`;
    await tx.outbox.updateMany({
      where: {
        publication_id: job.publication,
        lease_token: job.token,
        state: "leased",
      },
      data: { state: "ready", lease_token: null, lease_until: null },
    });
  });
}
type Change = {
  status?: string;
  reason?: string | null;
  attempt?: string | null;
  receipt?: Prisma.InputJsonValue;
};
async function record(tx: Tx, id: string, action: string, change: Change) {
  const row = await tx.publications.findUniqueOrThrow({ where: { id } });
  const entry = {
    at: new Date().toISOString(),
    action,
    text: change.reason ?? "",
  };
  await tx.publications.update({
    where: { id },
    data: {
      ...change,
      revision: { increment: 1 },
      updated_at: new Date(),
      history: [...(row.history as Prisma.InputJsonArray), entry],
    },
  });
}
const finish = (tx: Tx, publication_id: string, state = "done") =>
  tx.outbox.update({
    where: { publication_id },
    data: { state, lease_token: null, lease_until: null },
  });
const defer = (tx: Tx, publication_id: string, seconds: number) =>
  tx.outbox.update({
    where: { publication_id },
    data: {
      state: "ready",
      next_attempt: new Date(Date.now() + seconds * 1000),
      lease_token: null,
      lease_until: null,
    },
  });
// An unknown result stops the workspace until the owner has looked.
async function stop(tx: Tx, workspace_id: string, actor: string) {
  const data = {
    paused: true,
    actor,
    reason:
      "A delivery has an unknown result. Check the destination, then resume.",
    updated_at: new Date(),
  };
  await tx.delivery_controls.upsert({
    where: { workspace_id },
    create: { workspace_id, ...data },
    update: data,
  });
}
async function review(tx: Tx, workspace_id: string, id: string) {
  const row = await tx.reviews.findFirst({ where: { workspace_id, id } });
  return row as unknown as Review | null;
}
async function mark(
  tx: Tx,
  r: Review,
  actor: string,
  action: string,
  delivery: Delivery | undefined,
) {
  await tx.reviews.update({
    where: { id: r.id },
    data: {
      ...(delivery ? { delivery } : {}),
      version: { increment: 1 },
      updated_at: new Date(),
      history: [
        ...r.history,
        {
          id: randomUUID(),
          actor,
          action,
          text: delivery?.reason ?? "",
          parent: null,
          at: new Date().toISOString(),
        },
      ],
    },
  });
}
export type Outcome =
  | { status: "confirmed"; delivery: Delivery }
  | {
      status: "retry" | "failed" | "blocked" | "uncertain";
      reason: string;
      after?: number;
    };
export function classifyFailure(e: unknown): Outcome {
  if (e instanceof FacebookError) {
    if (e.retry) return { status: "retry", reason: e.message, after: e.after };
    if (e.message.startsWith("Unknown"))
      return { status: "uncertain", reason: e.message };
    return {
      status: /^(Expired|Denied|Wrong account|Page task|No eligible)/.test(
        e.message,
      )
        ? "blocked"
        : "failed",
      reason: e.message,
    };
  }
  if (e instanceof WpError)
    return {
      status: e.status === "uncertain" ? "uncertain" : "blocked",
      reason: e.message,
    };
  return {
    status: "uncertain",
    reason: "Unknown outcome. Check the destination before any further action.",
  };
}
async function prepare(tx: Tx, workspace_id: string, actor: string, r: Review) {
  if (r.delivery && !["paused", "draft"].includes(r.delivery.status))
    throw new Held("Already attempted. Check the review before resending.");
  if (r.snapshot.facebook) {
    const page = await preparePage(tx, workspace_id, actor, r);
    const first = await unopened(tx, workspace_id, r);
    return page && { kind: "facebook" as const, first, ...page };
  }
  if (r.snapshot.channel) {
    const ready = await prepareChannel(tx, workspace_id, actor, r);
    const first = await unopened(tx, workspace_id, r);
    return ready && { kind: "channel" as const, first, ...ready };
  }
  const { target, item } = r.snapshot,
    remote = r.delivery?.remote;
  if (!target || !remote)
    throw new Held("Create the reviewed website draft first.");
  await currentApproval(tx, workspace_id, r);
  if (target.site === demoSite) {
    if (!settings().DEMO_ENABLED) throw new Held("Simulation is disabled.");
    return {
      kind: "website" as const,
      target,
      item,
      remote,
      cms: wordpressCms(simulated(item, target, remote)),
    };
  }
  if (target.site === process.env.WP_STAGING_ORIGIN)
    throw new Held("Publish staging articles from the Approval queue.");
  const cms = await siteCms(tx, workspace_id, actor, target);
  return { kind: "website" as const, target, item, remote, cms };
}
type Ready = NonNullable<Awaited<ReturnType<typeof prepare>>>;
export async function send(ready: Ready): Promise<Delivery> {
  // A post must never lead visitors to an article that does not open yet.
  if (ready.kind !== "website" && ready.first && !(await opens(ready.first)))
    throw new FacebookError(
      "The linked article does not open for visitors yet",
      true,
      300,
    );
  if (ready.kind === "channel") {
    const { channel, posting, art, url } = ready;
    const picture =
      art &&
      (await drawForPost(async () => ({
        ...(await photo(posting.item, await draw(art))),
        url,
      })));
    const at = new Date().toISOString();
    const sent = await channels[channel.network].post({ ...posting, picture });
    return {
      status: "published",
      receipt: {
        page: asPage(channel),
        remoteId: sent.id,
        permalink: sent.permalink,
        at,
        kind: posting.item.graphic ? "photo" : "link",
        simulated: false,
        state: sent.state,
      },
    };
  }
  if (ready.kind === "facebook") {
    const { account, facebook, item, art } = ready;
    const png = art && (await drawForPost(() => draw(art)));
    return {
      status: "published",
      receipt: await post(account, facebook, item, png),
    };
  }
  const { target, item, remote, cms } = ready;
  return {
    status: "published",
    remote: await cms.deliver(target, item, remote),
  };
}
function matchesDelivery(ready: Ready, result: Delivery) {
  if (result.status !== "published") return false;
  if (ready.kind !== "website") {
    const receipt = result.receipt;
    const [page, item] =
      ready.kind === "facebook"
        ? [ready.facebook, ready.item]
        : [asPage(ready.channel), ready.posting.item];
    return (
      !!receipt &&
      !!receipt.remoteId.trim() &&
      receipt.page.id === page.id &&
      receipt.simulated === page.simulated &&
      receipt.page.simulated === receipt.simulated &&
      receipt.kind === (item.graphic ? "photo" : "link") &&
      Number.isFinite(Date.parse(receipt.at))
    );
  }
  if (
    !result.remote ||
    result.remote.id !== ready.remote.id ||
    // Only WordPress numbers its images. Other platforms may move the file.
    (typeof ready.remote.media === "number" &&
      result.remote.media !== ready.remote.media) ||
    !result.remote.fingerprint
  )
    return false;
  const link = new URL(result.remote.link);
  return (
    link.protocol === "https:" &&
    !link.username &&
    !link.password &&
    link.origin === ready.target.site
  );
}
export async function processDelivery(input: unknown, transport = send) {
  const { publication: id, workspace, token } = payload.parse(input);
  const started = Date.now();
  const log = (status: string, attempt = 0, lag = 0) =>
    console.info(
      JSON.stringify({
        event: "delivery",
        publication: id,
        status,
        attempt,
        lagMs: lag,
        ms: Date.now() - started,
      }),
    );
  const job = await asOwner(workspace, async (tx, owner) => {
    const out = await tx.outbox.findFirst({
      where: { publication_id: id, lease_token: token, state: "leased" },
    });
    // Duplicate, cancelled or reclaimed jobs have no valid lease.
    if (!out?.lease_until || out.lease_until <= new Date()) return;
    const p = await tx.publications.findUniqueOrThrow({ where: { id } });
    const r = await review(tx, workspace, p.review_id);
    if (p.status === "sending") {
      if (p.attempt === token) return;
      const reason =
        "Worker stopped after sending began. Check the destination before any further action.";
      await record(tx, id, "uncertain", {
        status: "uncertain",
        reason,
        attempt: null,
      });
      if (r?.delivery?.status === "sending")
        await mark(tx, r, p.actor, "delivery_uncertain", {
          ...r.delivery,
          status: "uncertain",
          reason,
        });
      await stop(tx, workspace, owner.id);
      await finish(tx, id);
      log("uncertain", out.attempts);
      return;
    }
    if (!r || !["scheduled", "waiting_dependency"].includes(p.status)) {
      await finish(tx, id);
      return;
    }
    // A queue notification can arrive early. The schedule remains authoritative.
    if (p.due_utc.getTime() > Date.now()) {
      await tx.outbox.update({
        where: { publication_id: id },
        data: {
          state: "ready",
          next_attempt: p.due_utc,
          lease_token: null,
          lease_until: null,
        },
      });
      return;
    }
    const controls = await tx.delivery_controls.findUnique({
      where: { workspace_id: workspace },
    });
    if (
      frozen(workspace) ||
      controls?.paused ||
      (await tx.batch_items.count({
        where: {
          workspace_id: workspace,
          review_id: p.review_id,
          batches: { state: "paused" },
        },
      }))
    ) {
      await defer(tx, id, 30);
      return;
    }
    const lag = Date.now() - p.due_utc.getTime();
    try {
      if (!owner.valid || p.actor !== owner.id)
        throw new Held("Owner access changed. Schedule again.");
      // Retries keep their own schedule. Only first attempts can miss the window.
      if (!out.attempts && lag > window)
        throw new Held("Missed its time by over six hours. Choose a new time.");
      const ready = await prepare(tx, workspace, p.actor, r);
      if (!ready) {
        if (p.status !== "waiting_dependency")
          await record(tx, id, "waiting_dependency", {
            status: "waiting_dependency",
            reason: "Waiting for the linked website article.",
          });
        await defer(tx, id, 60);
        return;
      }
      await record(tx, id, "sending", {
        status: "sending",
        reason: null,
        attempt: token,
      });
      await mark(tx, r, p.actor, "scheduled_send", {
        ...(r.delivery?.remote ? { remote: r.delivery.remote } : {}),
        status: "sending",
      });
      await tx.outbox.update({
        where: { publication_id: id },
        data: { attempts: { increment: 1 } },
      });
      return {
        ready,
        version: r.version + 1,
        remote: r.delivery?.remote,
        attempt: out.attempts + 1,
        lag,
      };
    } catch (e) {
      if (!(e instanceof Held)) throw e;
      await record(tx, id, "blocked", { status: "blocked", reason: e.message });
      await finish(tx, id);
      log("blocked", out.attempts, lag);
      return;
    }
  }).catch((error: unknown) => {
    if (!(error instanceof MissingOwner)) throw error;
    log("orphan");
  });
  if (!job) return;
  let result: Outcome;
  try {
    const delivery = await transport(job.ready);
    result = matchesDelivery(job.ready, delivery)
      ? { status: "confirmed", delivery }
      : {
          status: "uncertain",
          reason:
            "Receipt does not match the approved destination. Inspect it before any further action.",
        };
  } catch (e) {
    result = classifyFailure(e);
  }
  if (result.status === "retry" && job.attempt >= maxAttempts)
    result = {
      status: "failed",
      reason: result.reason + ". Stopped after " + maxAttempts + " attempts.",
    };
  const outcome = result;
  await asOwner(workspace, async (tx, owner) => {
    const p = await tx.publications.findUniqueOrThrow({ where: { id } });
    const r = await review(tx, workspace, p.review_id);
    const mine = p.status === "sending" && p.attempt === token;
    const late =
      p.status === "uncertain" &&
      outcome.status === "confirmed" &&
      r?.delivery?.status === "uncertain";
    if (!r || (!mine && !late) || !accepts(r, job.version)) return;
    if (outcome.status === "blocked") {
      const { ready } = job;
      if (ready.kind === "website" && outcome.reason === denied)
        await dropSite(tx, workspace, reconnect(ready.target.platform));
      if (ready.kind === "channel" && outcome.reason.startsWith("Expired")) {
        const { network } = ready.channel;
        await dropChannel(tx, workspace, network, reconnectText(network));
      }
    }
    const delivery: Delivery =
      outcome.status === "confirmed"
        ? outcome.delivery
        : {
            ...(job.remote ? { remote: job.remote } : {}),
            status:
              outcome.status === "uncertain"
                ? "uncertain"
                : job.remote
                  ? "draft"
                  : "paused",
            reason: outcome.reason,
          };
    await mark(
      tx,
      r,
      p.actor,
      delivery.receipt?.simulated
        ? "simulated_receipt"
        : "delivery_" + outcome.status,
      delivery,
    );
    if (outcome.status === "confirmed") {
      await record(tx, id, "confirmed", {
        status: "confirmed",
        reason: null,
        attempt: null,
        ...(outcome.delivery.receipt
          ? { receipt: outcome.delivery.receipt }
          : {}),
      });
      await finish(tx, id);
    } else if (outcome.status === "retry") {
      const seconds = backoff(job.attempt, outcome.after);
      await record(tx, id, "retry", {
        status: "scheduled",
        attempt: null,
        reason:
          outcome.reason +
          ". Attempt " +
          job.attempt +
          " of " +
          maxAttempts +
          ", next in " +
          seconds +
          " seconds.",
      });
      await defer(tx, id, seconds);
    } else {
      await record(tx, id, outcome.status, {
        status: outcome.status,
        reason: outcome.reason,
        attempt: null,
      });
      await finish(tx, id, outcome.status === "failed" ? "dead" : "done");
      if (outcome.status === "uncertain") await stop(tx, workspace, owner.id);
    }
  });
  log(outcome.status, job.attempt, job.lag);
}
