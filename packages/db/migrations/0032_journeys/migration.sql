ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights','followup','crm','report','journey'));
CREATE TABLE journeys (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL, design jsonb NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 active boolean NOT NULL DEFAULT false, UNIQUE(workspace_id,id)
);
CREATE TABLE journey_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL,
 flow uuid NOT NULL, sale uuid NOT NULL, customer uuid NOT NULL,
 trigger text NOT NULL, task text NOT NULL, assignee uuid NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 state text NOT NULL CHECK(state IN ('waiting','review','assigned','done','cancelled')),
 note text NOT NULL, due timestamptz NOT NULL, released timestamptz,
 UNIQUE(workspace_id,flow,sale),
 FOREIGN KEY(workspace_id,flow) REFERENCES journeys(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX journey_runs_workspace_id_customer_idx ON journey_runs(workspace_id,customer);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['journeys','journey_runs'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
