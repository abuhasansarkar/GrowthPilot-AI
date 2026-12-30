CREATE TABLE client_pilots (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,
 data jsonb NOT NULL
);
ALTER TABLE client_pilots ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_pilots FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON client_pilots TO gp_runtime;
CREATE POLICY pilot_owner ON client_pilots TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
