ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights','followup','crm'));

CREATE TABLE crm_links (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL, active boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 1,
 secret uuid NOT NULL DEFAULT gen_random_uuid(), destination text NOT NULL
);
CREATE TABLE crm_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES crm_links ON DELETE CASCADE,
 contact_id uuid REFERENCES followup_contacts ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('test','contact.upsert','contact.withdraw')),
 version integer NOT NULL, stage text CHECK(stage IN ('new','contacted','won','lost')),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','retry','delivered','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), received_at timestamptz,
 detail text, next_at timestamptz, UNIQUE(workspace_id,contact_id,version),
 CHECK((kind='test')=(contact_id IS NULL)), CHECK((kind='contact.upsert')=(stage IS NOT NULL))
);
CREATE INDEX crm_recent ON crm_events(workspace_id,created_at DESC);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['crm_links','crm_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
