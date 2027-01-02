-- Expand only. The previous release ignores these tables.
-- Who the business is for and why it is chosen. One text for each workspace.
CREATE TABLE positions(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- What the owner plans and spends in a month, by the way customers find the business.
CREATE TABLE budget_plans(
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 month text NOT NULL CHECK(month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,month)
);
-- What the owner keeps, stops and starts after a quarter. The numbers are read again each time.
CREATE TABLE quarter_reviews(
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 quarter text NOT NULL CHECK(quarter ~ '^20[0-9]{2}-Q[1-4]$'),
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,quarter)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['positions','budget_plans','quarter_reviews'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
-- Editors write the posts, so their assistant knows the position. They cannot change it.
CREATE POLICY editor_reads ON positions FOR SELECT TO gp_runtime USING(workspace_id=current_workspace()
 AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
  AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
