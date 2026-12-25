import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  type InstagramState,
  demoLimit,
  instagramAction,
} from "../../packages/contracts/instagram";
import type { Review, Delivery } from "../../packages/contracts/review";
import { currentApproval, graphic, Held } from "../../packages/db/delivery";
import { frozen } from "../../packages/providers/release";
import {
  fingerprint,
  prepareInstagram,
} from "../../packages/providers/instagram";
import { settings } from "../../packages/providers";
import { pending } from "../../packages/contracts/calendar";
import { audit, parse } from "./workspaces";
import type { Actor } from "./identity";
import { linkedInAction } from "../../packages/contracts/linkedin";
import { prepareLinkedIn } from "../../packages/providers/linkedin";
type Network = "instagram" | "linkedin";
type Tx = Prisma.TransactionClient;
export async function profile(
  tx: Tx,
  workspace_id: string,
  actor: string,
  network: Network = "instagram",
): Promise<InstagramState> {
  const where = { workspace_id };
  const row =
    network === "linkedin"
      ? await tx.linkedin_demo_accounts.findUnique({ where })
      : await tx.instagram_demo_accounts.findUnique({ where });
  const handle = row?.actor === actor ? row.handle : null;
  const filter = {
    where: {
      workspace_id,
      handle: handle ?? "",
      created_at: { gt: new Date(Date.now() - 86400000) },
    },
  };
  const used = !handle
    ? 0
    : network === "linkedin"
      ? await tx.linkedin_demo_posts.count(filter)
      : await tx.instagram_demo_posts.count(filter);
  return {
    handle,
    connected: !!(handle && row?.connected),
    revision: row?.revision ?? 0,
    used,
  };
}
export async function simulate(
  tx: Tx,
  workspace_id: string,
  actor: Actor,
  raw: unknown,
  network: Network,
) {
  if (!settings().DEMO_ENABLED) throw new NotFoundException();
  const linked = network === "linkedin";
  const name = linked ? "LinkedIn" : "Instagram";
  const input = parse(linked ? linkedInAction : instagramAction, raw);
  const account = await profile(tx, workspace_id, actor.id, network);
  const conflict = () =>
    new ConflictException(
      name + " account or approval changed. Refresh the queue.",
    );
  if (input.action !== "verify" && account.revision !== input.revision)
    throw conflict();
  if (input.action === "connect" || input.action === "revoke") {
    if (input.action === "revoke" && !account.connected) throw conflict();
    const data = {
      actor: actor.id,
      handle: input.action === "connect" ? input.handle : account.handle!,
      connected: input.action === "connect",
      revision: account.revision + 1,
    };
    const args = {
      where: { workspace_id },
      create: { workspace_id, ...data },
      update: data,
    };
    if (linked) await tx.linkedin_demo_accounts.upsert(args);
    else await tx.instagram_demo_accounts.upsert(args);
    await audit(tx, actor, workspace_id, network + "_demo_" + input.action);
    return {
      message: data.connected
        ? "Demo account connected."
        : "Demo access revoked.",
    };
  }
  const row = (await tx.reviews.findFirst({
    where: { workspace_id, id: input.id },
  })) as unknown as Review | null;
  if (!row) throw new NotFoundException();
  const handle = row.snapshot[network];
  if (!handle || handle !== account.handle || !account.connected)
    throw conflict();
  const receipt = row.delivery?.[network];
  if (input.action === "verify" || receipt) {
    const where = {
      workspace_id_review_id: { workspace_id, review_id: row.id },
    };
    const post = linked
      ? await tx.linkedin_demo_posts.findUnique({ where })
      : await tx.instagram_demo_posts.findUnique({ where });
    if (
      !post ||
      !receipt ||
      post.handle !== handle ||
      post.media_id !== receipt.media ||
      post.approved_hash !== row.hash ||
      fingerprint(post) !== receipt.digest
    )
      throw new ConflictException(
        "Simulated receipt does not match. Check history.",
      );
    await audit(tx, actor, workspace_id, network + "_demo_verify", row.id);
    return { message: "Verified against the local " + name + " simulator." };
  }
  if (
    row.version !== input.version ||
    row.delivery ||
    (await tx.publications.count({
      where: { workspace_id, review_id: row.id, status: { in: pending } },
    }))
  )
    throw conflict();
  if (frozen(workspace_id)) throw new ForbiddenException("Outbound paused.");
  if (account.used >= demoLimit)
    throw new ConflictException("Demo quota reached for this account.");
  try {
    await currentApproval(tx, workspace_id, row);
    const prepare = !linked ? prepareInstagram : prepareLinkedIn;
    const media = await prepare(
      row.snapshot.item,
      await graphic(tx, workspace_id, row),
    );
    const data = {
      workspace_id,
      handle,
      review_id: row.id,
      approved_hash: row.hash,
      ...media,
    };
    const post = linked
      ? await tx.linkedin_demo_posts.create({ data })
      : await tx.instagram_demo_posts.create({ data });
    const delivery: Delivery = {
      status: "published",
      [network]: {
        media: post.media_id,
        digest: fingerprint(post),
        at: post.created_at.toISOString(),
        simulated: true,
      },
    };
    await tx.reviews.update({
      where: { id: row.id },
      data: {
        delivery,
        version: { increment: 1 },
        updated_at: new Date(),
        history: [
          ...row.history,
          {
            id: crypto.randomUUID(),
            actor: actor.id,
            at: new Date().toISOString(),
            action: network + "_demo_publish",
            text: handle,
            parent: null,
          },
        ],
      },
    });
    await audit(tx, actor, workspace_id, network + "_demo_publish", row.id);
    return { message: "Simulated " + name + " post saved locally." };
  } catch (e) {
    if (e instanceof Held) throw new ConflictException(e.message);
    throw e;
  }
}
