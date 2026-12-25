CREATE TABLE campaigns (
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
workspace_id uuid NOT NULL REFERENCES workspaces,
revision integer NOT NULL DEFAULT 1,
snapshot jsonb NOT NULL,
previous jsonb,
updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX campaigns_recent ON campaigns(workspace_id,updated_at DESC);
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns FORCE ROW LEVEL SECURITY;
CREATE POLICY campaign_scope ON campaigns TO gp_runtime USING (
workspace_id=current_workspace() AND EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role IN ('owner','editor')));
GRANT SELECT, INSERT, UPDATE ON campaigns TO gp_runtime;
