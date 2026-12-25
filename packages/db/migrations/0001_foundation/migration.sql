CREATE TABLE workspaces (
  workspace_id uuid PRIMARY KEY,
  name text NOT NULL,
  timezone text NOT NULL,
  locale text NOT NULL,
  service text,
  city text,
  cta text,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL
);
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON workspaces TO gp_runtime
  USING (workspace_id = nullif(current_setting('app.workspace_id', true),'')::uuid);
GRANT SELECT ON workspaces TO gp_runtime;
