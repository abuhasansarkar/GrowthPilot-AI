-- Imported media cost. A platform can restate a day, so the row keeps a revision instead of a second entry.
CREATE TABLE ad_costs (
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE, ref text NOT NULL CHECK(length(ref) BETWEEN 1 AND 80),
 day text NOT NULL, platform text NOT NULL, market text NOT NULL CHECK(market IN ('B2B','B2C')),
 campaign uuid, label text NOT NULL CHECK(length(label) BETWEEN 1 AND 160),
 currency text NOT NULL CHECK(currency='USD'), amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 999999999999),
 impressions integer CHECK(impressions>=0), clicks integer CHECK(clicks>=0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), PRIMARY KEY(workspace_id,ref)
);
CREATE INDEX ad_costs_day ON ad_costs(workspace_id,day);
-- Previews never reach an ad platform. Approval binds the exact content by hash.
CREATE TABLE ad_previews (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 draft jsonb NOT NULL CHECK(jsonb_typeof(draft)='object'), approval jsonb, archived boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,id)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ad_costs','ad_previews'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
