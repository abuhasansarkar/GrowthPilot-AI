import { ownerAccess } from "../../packages/contracts/owner-security";
import { z } from "zod";
import { transaction } from "../../packages/db";
import { saveSources, changed, expireRuns } from "../../packages/db/hub";
import { auditSeo } from "../../packages/providers/seo";
import type { Report } from "../../packages/contracts/seo";
import { crawl } from "../../packages/providers/crawl";
import {
  NoAnswer,
  reason,
  verifyOwner,
  validateUrl,
  sourceReader,
} from "../../packages/providers/website";
import { settings } from "../../packages/providers";
const payload = z.strictObject({
  workspace: z.uuid(),
  run: z.uuid(),
  actor: z.string().min(1),
});
export async function processScan(input: unknown) {
  const { actor, workspace: workspace_id, run: id } = payload.parse(input);
  const scope = { id, workspace_id, actor };
  const fixture = settings().DEMO_ENABLED;
  const site = await transaction(actor, workspace_id, async (tx) => {
    await expireRuns(tx, workspace_id);
    const run = await tx.crawl_runs.findFirst({
      where: { ...scope, status: "queued" },
      include: { sites: true },
    });
    if (!run) return;
    const owner = await tx.memberships.findFirst({
      where: {
        workspace_id,
        user_id: actor,
        role: "owner",
        user: { emailVerified: true },
      },
      include: {
        user: { select: { createdAt: true, twoFactorEnabled: true } },
      },
    });
    if (
      !run.sites?.verified_at ||
      !owner ||
      !ownerAccess(owner.user) ||
      !run.consent_at
    ) {
      await tx.crawl_runs.update({
        where: { id },
        data: {
          status: "failed",
          reason: "Permission or verification changed",
          ...changed(),
        },
      });
      return;
    }
    await tx.crawl_runs.update({
      where: { id },
      data: { status: "running", ...changed() },
    });
    return { ...run.sites, repair: run.repair };
  });
  if (!site) return;
  let verified = false;
  try {
    const url = validateUrl(site.url, fixture);
    const reader = sourceReader(url, site.challenge, fixture, site.repair);
    const signal = AbortSignal.timeout(30000);
    await verifyOwner(url, site.challenge, reader, signal);
    verified = true;
    const results = await crawl(
      url,
      reader,
      signal,
      fixture && url.hostname.endsWith(".test"),
    );
    await transaction(actor, workspace_id, async (tx) => {
      if (
        !(await tx.crawl_runs.count({ where: { ...scope, status: "running" } }))
      )
        return;
      const owner = await tx.memberships.findFirst({
        where: {
          workspace_id,
          user_id: actor,
          role: "owner",
          user: { emailVerified: true },
        },
        include: {
          user: { select: { createdAt: true, twoFactorEnabled: true } },
        },
      });
      const current = await tx.sites.findFirst({
        where: {
          id: site.id,
          workspace_id,
          revision: site.revision,
          verified_at: { not: null },
        },
      });
      if (!owner || !ownerAccess(owner.user) || !current) {
        await tx.crawl_runs.update({
          where: { id },
          data: {
            status: "failed",
            reason: "Permission or site changed during scan",
            ...changed(),
          },
        });
        return;
      }
      const business = await tx.workspace.findUnique({
        where: { id: workspace_id },
        select: { city: true },
      });
      const seo = auditSeo(
        results,
        current.seo as Report | null,
        business?.city,
      );
      await tx.sites.update({
        where: { id: site.id, workspace_id, seo_version: current.seo_version },
        data: { seo, seo_version: { increment: 1 } },
      });
      await saveSources(tx, workspace_id, id, results);
      const count = results.filter((p) => !p.reason).length;
      await tx.crawl_runs.update({
        where: { id },
        data: {
          status: !count
            ? "failed"
            : count === results.length
              ? "completed"
              : "partial",
          ...changed(),
        },
      });
    });
  } catch (error) {
    const message = reason(error);
    await transaction(actor, workspace_id, async (tx) => {
      // An outage ends this scan only. The proof itself was not refuted.
      if (!verified && !(error instanceof NoAnswer))
        await tx.sites.updateMany({
          where: { workspace_id, id: site.id, revision: site.revision },
          data: { verified_at: null, reason: message, ...changed() },
        });
      await tx.crawl_runs.updateMany({
        where: { ...scope, status: "running" },
        data: { status: "failed", reason: message, ...changed() },
      });
    });
  }
}
