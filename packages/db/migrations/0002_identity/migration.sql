create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null, "twoFactorEnabled" boolean);

create table "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "twoFactor" ("id" text not null primary key, "secret" text not null, "backupCodes" text not null, "userId" text not null references "user" ("id") on delete cascade, "verified" boolean, "failedVerificationCount" integer, "lockedUntil" timestamptz);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");

create index "twoFactor_secret_idx" on "twoFactor" ("secret");

create index "twoFactor_userId_idx" on "twoFactor" ("userId");

GRANT SELECT, INSERT, UPDATE, DELETE ON "user","session",account,verification,"twoFactor" TO gp_runtime;
-- Sessions issued before enrollment must never acquire owner privileges.
CREATE FUNCTION expire_pre_mfa() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "session" WHERE "userId"=NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER enforce_mfa AFTER UPDATE OF "twoFactorEnabled" ON "user"
FOR EACH ROW WHEN (NEW."twoFactorEnabled" AND OLD."twoFactorEnabled" IS NOT TRUE)
EXECUTE FUNCTION expire_pre_mfa();

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payer text NOT NULL UNIQUE REFERENCES "user"(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE workspaces ADD COLUMN organization_id uuid REFERENCES organizations(id);
CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  user_id text NOT NULL REFERENCES "user"(id),
  role text NOT NULL CHECK(role IN ('owner','editor','reviewer','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  UNIQUE(workspace_id,user_id)
);
CREATE UNIQUE INDEX one_owner ON memberships(workspace_id) WHERE role='owner';
CREATE INDEX my_roles ON memberships(user_id,workspace_id);
CREATE FUNCTION require_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM memberships WHERE workspace_id=OLD.workspace_id AND role='owner')
  THEN RAISE EXCEPTION 'Workspace must retain an owner'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER keep_owner AFTER UPDATE OR DELETE ON memberships
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.role='owner') EXECUTE FUNCTION require_owner();
CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  email text NOT NULL,
  role text NOT NULL CHECK(role IN ('editor','reviewer','viewer')),
  digest text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX one_pending ON invitations(workspace_id,email) WHERE used_at IS NULL AND revoked_at IS NULL;
CREATE TABLE access_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  actor text NOT NULL REFERENCES "user"(id),
  action text NOT NULL,
  target text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION current_workspace() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.workspace_id',true),'')::uuid
$$;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY visible_roles ON memberships FOR SELECT TO gp_runtime
  USING(user_id=current_setting('app.actor',true) OR workspace_id=current_workspace());
CREATE POLICY scoped_roles ON memberships TO gp_runtime USING(workspace_id=current_workspace());
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_invites ON invitations TO gp_runtime USING(workspace_id=current_workspace());
ALTER TABLE access_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_events FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_events ON access_events TO gp_runtime USING(workspace_id=current_workspace());
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY payer_only ON organizations TO gp_runtime USING(payer=current_setting('app.actor',true));
DROP POLICY tenant ON workspaces;
CREATE POLICY tenant ON workspaces FOR SELECT TO gp_runtime USING (
  (organization_id IS NULL AND workspace_id=current_workspace() AND coalesce(current_setting('app.actor',true),'')='')
  OR (organization_id IS NOT NULL AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=workspaces.workspace_id AND m.user_id=current_setting('app.actor',true)))
);
CREATE POLICY create_brand ON workspaces FOR INSERT TO gp_runtime WITH CHECK(
  workspace_id=current_workspace() AND EXISTS(SELECT FROM organizations o WHERE o.id=organization_id)
);
GRANT INSERT ON workspaces,access_events TO gp_runtime;
GRANT SELECT,INSERT,UPDATE ON organizations,invitations TO gp_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON memberships TO gp_runtime;
