-- Expand only. The previous release ignores these tables and never claims the new job kind.
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights','followup','crm','report','journey','briefing'));
CREATE TABLE audiences (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 market text NOT NULL CHECK(market IN ('B2B','B2C')), profile jsonb NOT NULL CHECK(jsonb_typeof(profile)='object'),
 archived boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,id)
);
CREATE TABLE goals (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 market text NOT NULL CHECK(market IN ('B2B','B2C')), metric text NOT NULL, starts text NOT NULL,
 horizon integer NOT NULL CHECK(horizon IN (30,60,90)), baseline bigint, target bigint NOT NULL CHECK(target BETWEEN 1 AND 999999999999),
 closed boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 1 CHECK(revision>0), UNIQUE(workspace_id,id)
);
CREATE TABLE experiments (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 design jsonb NOT NULL CHECK(jsonb_typeof(design)='object'), result jsonb,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), UNIQUE(workspace_id,id)
);
-- One decision per recommendation and period. The evidence is kept as the owner saw it.
CREATE TABLE decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 key text NOT NULL CHECK(length(key) BETWEEN 1 AND 160), actor text NOT NULL REFERENCES "user"(id),
 advice jsonb NOT NULL CHECK(jsonb_typeof(advice)='object'),
 state text NOT NULL CHECK(state IN ('accepted','dismissed')), note text NOT NULL DEFAULT '' CHECK(length(note)<=400),
 baseline jsonb, review_on text, outcome text CHECK(outcome IN ('worked','mixed','failed')), measured bigint,
 score jsonb, revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,key), UNIQUE(workspace_id,id)
);
CREATE TABLE briefing_plans (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE, actor text NOT NULL,
 active boolean NOT NULL DEFAULT false, weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 clock text NOT NULL CHECK(clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), issue text,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE TABLE briefings (
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE, day text NOT NULL,
 content jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,day)
);
CREATE TABLE office_tasks (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 160), note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 assignee uuid NOT NULL, due text NOT NULL, decision uuid,
 done_at timestamptz, revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id), FOREIGN KEY(workspace_id,decision) REFERENCES decisions(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX office_tasks_due ON office_tasks(workspace_id,due) WHERE done_at IS NULL;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['audiences','goals','experiments','decisions','briefing_plans','briefings','office_tasks'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
-- An editor reads and completes only the tasks assigned to that seat.
CREATE POLICY assignee_reads ON office_tasks FOR SELECT TO gp_runtime USING(workspace_id=current_workspace()
 AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.id=office_tasks.assignee
  AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
CREATE POLICY assignee_completes ON office_tasks FOR UPDATE TO gp_runtime USING(workspace_id=current_workspace()
 AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.id=office_tasks.assignee
  AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
