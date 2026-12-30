CREATE TABLE monthly_outcomes (
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 month text NOT NULL CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 segment text NOT NULL CHECK (segment IN ('B2B','B2C')),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 figures jsonb NOT NULL CHECK(jsonb_typeof(figures)='object'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,month,segment)
);
ALTER TABLE monthly_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_outcomes FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON monthly_outcomes TO gp_runtime;
CREATE POLICY outcomes_owner ON monthly_outcomes TO gp_runtime
 USING(workspace_id=current_workspace() AND EXISTS(
  SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
   AND m.user_id=current_setting('app.actor',true) AND m.role='owner'
 ));
