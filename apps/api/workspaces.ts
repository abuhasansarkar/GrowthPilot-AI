import { ApiQuery } from "@nestjs/swagger";
import { JsonBody, Creates, Returns } from "./api-body";
import { ownerAccess } from "../../packages/contracts/owner-security";
import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Req,
  Param,
  Query,
  Header,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Request } from "express";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import * as shape from "../../packages/contracts/responses";
import { z } from "zod";
import {
  brand,
  change,
  profile,
  type Change,
} from "../../packages/contracts/access";
import { tidy } from "../../packages/contracts/tidy";
import { firstPlan, nextWorkspace, writable } from "../../packages/db/billing";
import { transaction } from "../../packages/db";
import {
  auth,
  sendInvitation,
  principal,
  origin,
  type Actor,
} from "./identity";
import { limits } from "./limits";

type Tx = Prisma.TransactionClient;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function parse<T>(shape: z.ZodType<T>, input: unknown) {
  const result = shape.safeParse(tidy(input));
  if (!result.success) {
    // Names of fields only, never what somebody typed.
    const fields = [
      ...new Set(result.error.issues.map((i) => i.path.join("."))),
    ].filter(Boolean);
    throw new BadRequestException({
      code: "invalid_fields",
      message: "Check the form fields and try again.",
      ...(fields.length ? { field: fields[0], fields } : {}),
    });
  }
  return result.data;
}
// The size of one page, from 1 to 50.
export const limited = z
  .string()
  .regex(/^(?:[1-9]|[1-4][0-9]|50)$/)
  .optional();
export function scoped<T>(
  actor: Actor,
  id: string,
  run: (tx: Tx) => Promise<T>,
) {
  if (id) parse(z.uuid(), id);
  return transaction(
    actor.id,
    id,
    async (tx) => {
      if (
        actor.checkWrite &&
        id &&
        (await tx.memberships.count({
          where: { workspace_id: id, user_id: actor.id },
        }))
      )
        await writable(tx, id);
      return run(tx);
    },
    actor.reading,
  );
}
export const mfaNeeded = (message: string) =>
  new ForbiddenException({ code: "mfa_required", message });
export async function member(tx: Tx, actor: Actor, id: string) {
  const row = await tx.memberships.findUnique({
    where: { workspace_id_user_id: { workspace_id: id, user_id: actor.id } },
  });
  if (!row) throw new NotFoundException("Workspace unavailable");
  if (row.role === "owner" && !ownerAccess(actor))
    throw mfaNeeded("Enable MFA first");
  return row;
}
// Money, customers and strategy stay with the owner.
export async function owned<T>(
  req: Request,
  id: string,
  run: (tx: Tx, actor: Actor) => Promise<T>,
) {
  const actor = await principal(req);
  return scoped(actor, id, async (tx) => {
    if ((await member(tx, actor, id)).role !== "owner")
      throw new ForbiddenException();
    return run(tx, actor);
  });
}
export async function audit(
  tx: Tx,
  actor: Actor,
  workspace_id: string,
  action: string,
  target?: string,
) {
  await tx.access_events.createMany({
    data: [{ actor: actor.id, workspace_id, action, target }],
  });
}
async function applyChange(
  tx: Tx,
  actor: Actor,
  workspace_id: string,
  input: Change,
) {
  const now = new Date();
  if (input.action === "accept") {
    const invitation = await tx.invitations.findFirst({
      where: {
        workspace_id,
        digest: digest(input.token),
        email: actor.email.toLowerCase(),
        used_at: null,
        revoked_at: null,
        expires_at: { gt: now },
      },
    });
    if (!invitation)
      throw new ForbiddenException(
        "Invitation invalid, expired or already used. Check your email address.",
      );
    const inserted = await tx.memberships.createMany({
      data: [{ workspace_id, user_id: actor.id, role: invitation.role }],
      skipDuplicates: true,
    });
    if (!inserted.count) throw new ConflictException("Already a member");
    await tx.invitations.update({
      where: { id: invitation.id },
      data: { used_at: now },
    });
    await audit(tx, actor, workspace_id, "accept", invitation.id);
    return;
  }
  if (input.action === "leave") {
    // Leaving needs no MFA, so read the role without the owner check.
    const own = await tx.memberships.findUnique({
      where: { workspace_id_user_id: { workspace_id, user_id: actor.id } },
    });
    if (!own) throw new NotFoundException("Workspace unavailable");
    if (own.role === "owner")
      throw new ConflictException("Transfer ownership before you leave.");
    await audit(tx, actor, workspace_id, "leave", own.id);
    await tx.memberships.delete({ where: { id: own.id } });
    return;
  }
  const self = await member(tx, actor, workspace_id);
  if (self.role !== "owner")
    throw new ForbiddenException("Only an owner can manage access");
  if (input.action === "invite") {
    if (
      await tx.memberships.findFirst({
        where: { workspace_id, user: { email: input.email } },
      })
    )
      throw new ConflictException("Already a member");
    await tx.invitations.updateMany({
      where: {
        workspace_id,
        email: input.email,
        used_at: null,
        revoked_at: null,
      },
      data: { revoked_at: now },
    });
    const token = randomBytes(32).toString("hex");
    const invite = await tx.invitations.create({
      data: {
        workspace_id,
        email: input.email,
        role: input.role,
        digest: digest(token),
        expires_at: new Date(Date.now() + 48 * 3600000),
      },
    });
    await audit(tx, actor, workspace_id, "invite:" + input.role, invite.id);
    const { name } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspace_id },
      select: { name: true },
    });
    return { token, email: input.email, name, role: input.role };
  }
  if (input.action === "cancel") {
    const result = await tx.invitations.updateMany({
      where: { id: input.id, workspace_id, revoked_at: null, used_at: null },
      data: { revoked_at: now },
    });
    if (!result.count) throw new NotFoundException();
  } else {
    const target = await tx.memberships.findFirst({
      where: { workspace_id, id: input.id },
      include: { user: { select: { twoFactorEnabled: true } } },
    });
    if (!target) throw new NotFoundException();
    if (target.role === "owner")
      throw new ConflictException(
        "Transfer ownership before removing or changing the owner",
      );
    const update = { updated_at: now, revision: { increment: 1 } };
    if (input.action === "remove")
      await tx.memberships.delete({ where: { id: target.id } });
    else if (input.action === "role")
      await tx.memberships.update({
        where: { id: target.id },
        data: { ...update, role: input.role },
      });
    else {
      if (!target.user.twoFactorEnabled)
        throw new ConflictException("New owner must enable MFA first");
      await tx.memberships.update({
        where: { id: self.id },
        data: { ...update, role: "editor" },
      });
      await tx.memberships.update({
        where: { id: target.id },
        data: { ...update, role: "owner" },
      });
      await tx.invitations.updateMany({
        where: { workspace_id, revoked_at: null, used_at: null },
        data: { revoked_at: now },
      });
    }
  }
  await audit(
    tx,
    actor,
    workspace_id,
    input.action === "role" ? "role:" + input.role : input.action,
    input.id,
  );
}
// A Google account has no password here, so it confirms with its authenticator.
async function confirmSelf(actor: Actor, secret: string) {
  await limits(actor.id);
  try {
    if (actor.google)
      await auth.api.verifyTOTP({
        headers: actor.headers,
        body: { code: secret },
      });
    else
      await auth.api.verifyPassword({
        headers: actor.headers,
        body: { password: secret },
      });
  } catch {
    throw new UnauthorizedException("Reauthentication failed");
  }
}
const closeRequest = z.strictObject({ password: z.string().max(128) });
@Controller("v1/account")
export class Accounts {
  // The website asks before it shows the form for another workspace.
  @Get("allowance")
  @Returns(shape.allowance)
  @Header("Cache-Control", "private, no-store")
  async allowance(@Req() req: Request) {
    const actor = await principal(req);
    return scoped(actor, "", (tx) => nextWorkspace(tx, actor.id));
  }
  @Post("close")
  @Creates(shape.done)
  @JsonBody(closeRequest)
  async close(@Req() req: Request, @Body() body: unknown) {
    const actor = await principal(req);
    const { password } = parse(closeRequest, body);
    // Without a password or an authenticator, the fresh Google session is the proof.
    if (!actor.google || actor.twoFactorEnabled)
      await confirmSelf(actor, password);
    const [row] = await transaction(
      actor.id,
      "",
      (tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT close_account() AS ok`,
    );
    if (!row?.ok)
      throw new ConflictException(
        "You still own a workspace. Transfer it, or delete it in Billing and wait until it is gone.",
      );
    return { ok: true };
  }
}
@Controller("v1/workspaces")
export class Workspaces {
  @Get()
  @Returns(shape.workspaceList)
  @ApiQuery({
    name: "q",
    required: false,
    schema: { type: "string", maxLength: 80 },
  })
  @Header("Cache-Control", "private, no-store")
  async list(@Req() req: Request, @Query("q") query?: string) {
    const actor = await principal(req);
    const q = parse(z.string().max(80), query ?? "");
    return scoped(actor, "", async (tx) => {
      const rows = await tx.memberships.findMany({
        where: {
          user_id: actor.id,
          workspaces: { name: { contains: q, mode: "insensitive" } },
        },
        select: {
          role: true,
          workspaces: { select: { id: true, name: true } },
        },
        orderBy: { created_at: "asc" },
      });
      return rows.map((row) => ({ ...row.workspaces, role: row.role }));
    });
  }
  @Post()
  @Creates(shape.created)
  @JsonBody(brand)
  async create(@Req() req: Request, @Body() body: unknown) {
    const actor = await principal(req);
    if (!ownerAccess(actor))
      throw mfaNeeded("Enable MFA before creating a workspace");
    const data = parse(brand, body),
      id = randomUUID();
    return scoped(actor, id, async (tx) => {
      // Two requests at once must not both count as the first workspace.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"account:" + actor.id},0))::text`;
      const { next, message } = await nextWorkspace(tx, actor.id);
      if (next === "none")
        throw new ForbiddenException({ code: "plan_needed", message });
      const org = await tx.organizations.upsert({
        where: { payer: actor.id },
        create: { payer: actor.id },
        update: { payer: actor.id },
      });
      await tx.workspace.createMany({
        data: [{ ...data, id, organization_id: org.id }],
      });
      await tx.memberships.createMany({
        data: [{ workspace_id: id, user_id: actor.id, role: "owner" }],
      });
      await firstPlan(tx, id, actor.id, next);
      await audit(tx, actor, id, "create");
      return { id };
    });
  }
  @Get(":id")
  @Returns(shape.workspaceDetail)
  @Header("Cache-Control", "private, no-store")
  async detail(@Req() req: Request, @Param("id") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      const { role } = await member(tx, actor, id);
      const business = await tx.workspace.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          name: true,
          timezone: true,
          locale: true,
          city: true,
          service: true,
          cta: true,
          revision: true,
        },
      });
      const members =
        role === "owner"
          ? await tx.memberships.findMany({
              where: { workspace_id: id },
              select: {
                role: true,
                id: true,
                user: { select: { email: true, twoFactorEnabled: true } },
              },
              orderBy: { created_at: "asc" },
            })
          : [];
      const invitations =
        role === "owner"
          ? await tx.invitations.findMany({
              where: { workspace_id: id, used_at: null, revoked_at: null },
              select: { id: true, email: true, role: true, expires_at: true },
            })
          : [];
      return {
        ...business,
        role,
        members: members.map((m) => ({
          id: m.id,
          role: m.role,
          email: m.user.email,
          mfa: !!m.user.twoFactorEnabled,
        })),
        invitations: invitations.map(({ expires_at, ...rest }) => ({
          ...rest,
          expiresAt: expires_at,
        })),
      };
    });
  }
  @Put(":id")
  @Returns(shape.done)
  @JsonBody(profile)
  async edit(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const { revision, ...data } = parse(profile, body);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const { count } = await tx.workspace.updateMany({
        where: { id, revision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (!count)
        throw new ConflictException(
          "Someone changed this profile. Reload to see the newest version.",
        );
      await audit(tx, actor, id, "profile");
      return { ok: true };
    });
  }
  @Post(":id/access")
  @Creates(shape.done)
  @JsonBody(change)
  async access(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(change, body);
    if (input.action === "transfer") await confirmSelf(actor, input.password);
    const mail = await scoped(actor, id, (tx) =>
      applyChange(tx, actor, id, input),
    );
    if (mail) {
      try {
        await sendInvitation(mail.email, {
          name: mail.name,
          by: actor.email,
          role: mail.role,
          url: origin + "/account#invite=" + id + "." + mail.token,
        });
      } catch {
        throw new ServiceUnavailableException(
          "Mail delivery failed. Cancel or resend the pending invitation.",
        );
      }
    }
    return { ok: true };
  }
}
