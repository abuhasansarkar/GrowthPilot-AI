CREATE TABLE social_connections(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid UNIQUE NOT NULL REFERENCES workspaces,
 actor text NOT NULL REFERENCES "user"(id), simulated boolean NOT NULL, page_id text NOT NULL,page_name text NOT NULL,
 secret text, scopes text[] NOT NULL, expires_at timestamptz, health text NOT NULL,
 revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE social_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY social_owner ON social_connections TO gp_runtime USING (
workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT SELECT,INSERT,UPDATE ON social_connections TO gp_runtime;
