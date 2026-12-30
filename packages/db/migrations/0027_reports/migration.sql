ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights','followup','crm','report'));
CREATE TABLE report_plans (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL, revision integer NOT NULL DEFAULT 1, weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 clock text NOT NULL, timezone text NOT NULL, next_at timestamptz, issue text
);
CREATE TABLE weekly_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES report_plans ON DELETE CASCADE,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, timezone text NOT NULL, summary jsonb NOT NULL,
 UNIQUE(workspace_id,ends_at)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['report_plans','weekly_reports'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
