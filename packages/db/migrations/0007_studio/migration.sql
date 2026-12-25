ALTER TABLE campaigns ADD UNIQUE(workspace_id,id);
CREATE TABLE studio_versions (
workspace_id uuid NOT NULL, campaign_id uuid NOT NULL, revision integer NOT NULL,
campaign_revision integer NOT NULL, author text NOT NULL REFERENCES "user"(id),
snapshot jsonb NOT NULL, hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
PRIMARY KEY(workspace_id,campaign_id,revision),
FOREIGN KEY(workspace_id,campaign_id) REFERENCES campaigns(workspace_id,id));
CREATE TABLE studio_assets (
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, campaign_id uuid NOT NULL,
author text NOT NULL REFERENCES "user"(id), rights boolean NOT NULL CHECK(rights), image bytea NOT NULL,
created_at timestamptz NOT NULL DEFAULT now(),
FOREIGN KEY(workspace_id,campaign_id) REFERENCES campaigns(workspace_id,id));
DO $$
DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['studio_versions','studio_assets'] LOOP
EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
EXECUTE format('CREATE POLICY studio_scope ON %I TO gp_runtime USING (workspace_id=current_workspace() AND EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role IN (''owner'',''editor'')))',t);
EXECUTE format('GRANT SELECT, INSERT ON %I TO gp_runtime',t);
END LOOP;
END $$;
