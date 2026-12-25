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
type Tx = Prisma.TransactionClient;
export async function profile(
  tx: Tx,
  workspace_id: string,
  actor: string,
): Promise<InstagramState> {
  const row = await tx.instagram_demo_accounts.findUnique({
    where: { workspace_id },
  });
  const handle = row?.actor === actor ? row.handle : null;
  const used = handle
    ? await tx.instagram_demo_posts.count({
        where: {
          workspace_id,
          handle,
          created_at: { gt: new Date(Date.now() - 86400000) },
        },
      })
    : 0;
  return {
    handle,
    connected: !!(handle && row?.connected),
    revision: row?.revision ?? 0,
    used,
  };
}
export async function instagram(
  tx: Tx,
  workspace_id: string,
  actor: Actor,
  raw: unknown,
) {
  if (!settings().DEMO_ENABLED) throw new NotFoundException();
  const input = parse(instagramAction, raw);
  const account = await profile(tx, workspace_id, actor.id);
  const conflict = () =>
    new ConflictException(
      "Instagram account or approval changed. Refresh the queue.",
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
    await tx.instagram_demo_accounts.upsert({
      where: { workspace_id },
      create: { workspace_id, ...data },
      update: data,
    });
    await audit(tx, actor, workspace_id, "instagram_demo_" + input.action);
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
  const handle = row.snapshot.instagram;
  if (!handle || handle !== account.handle || !account.connected)
    throw conflict();
  const receipt = row.delivery?.instagram;
  if (input.action === "verify" || receipt) {
    const post = await tx.instagram_demo_posts.findUnique({
      where: { workspace_id_review_id: { workspace_id, review_id: row.id } },
    });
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
    await audit(tx, actor, workspace_id, "instagram_demo_verify", row.id);
    return { message: "Verified against the local Instagram simulator." };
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
    const media = await prepareInstagram(
      row.snapshot.item,
      await graphic(tx, workspace_id, row),
    );
    const post = await tx.instagram_demo_posts.create({
      data: {
        workspace_id,
        handle,
        review_id: row.id,
        approved_hash: row.hash,
        ...media,
      },
    });
    const delivery: Delivery = {
      status: "published",
      instagram: {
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
            action: "instagram_demo_publish",
            text: handle,
            parent: null,
          },
        ],
      },
    });
    await audit(tx, actor, workspace_id, "instagram_demo_publish", row.id);
    return { message: "Simulated Instagram post saved locally." };
  } catch (e) {
    if (e instanceof Held) throw new ConflictException(e.message);
    throw e;
  }
}
