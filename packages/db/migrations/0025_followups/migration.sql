ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights','followup'));

CREATE TABLE followup_flows (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL, revision integer NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT false,
 steps jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE followup_contacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES followup_flows ON DELETE CASCADE,
 source_event_id text NOT NULL, email text NOT NULL CHECK(email=lower(email) AND email LIKE '%@example.test'),
 actor text NOT NULL, version integer NOT NULL, steps jsonb NOT NULL, secret uuid NOT NULL DEFAULT gen_random_uuid(),
 requested_at timestamptz NOT NULL DEFAULT now(), confirmed_at timestamptz, withdrawn_at timestamptz,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirm','queued','sending','complete','stopped','unsubscribed','failed','uncertain','expired')),
 sent integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0, due timestamptz NOT NULL DEFAULT now(),
 history jsonb NOT NULL DEFAULT '[]', stage text CHECK(stage IN ('new','contacted','won','lost')), revision integer NOT NULL DEFAULT 1,
 UNIQUE(workspace_id,email), UNIQUE(workspace_id,source_event_id),
 FOREIGN KEY(workspace_id,source_event_id) REFERENCES conversion_events(workspace_id,source_event_id) ON DELETE CASCADE,
 CHECK(sent=0 OR confirmed_at IS NOT NULL)
);
CREATE INDEX followup_latest ON followup_contacts(workspace_id,requested_at DESC);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['followup_flows','followup_contacts'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
