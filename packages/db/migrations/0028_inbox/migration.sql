CREATE TABLE inbox_threads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 channel text NOT NULL CHECK(channel IN ('instagram','facebook','email')), external_id uuid NOT NULL, sender text NOT NULL,
 assigned_to uuid REFERENCES memberships(id) ON DELETE SET NULL, revision integer NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','review','resolved')),
 tone text NOT NULL CHECK(tone IN ('positive','neutral','negative')), topic text NOT NULL,
 draft text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,channel,external_id), UNIQUE(workspace_id,id)
);
CREATE INDEX inbox_latest ON inbox_threads(workspace_id,updated_at DESC);
CREATE TABLE inbox_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL,thread_id uuid NOT NULL,
 event_id uuid NOT NULL,body text NOT NULL, simulated_reply boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,thread_id) REFERENCES inbox_threads(workspace_id,id) ON DELETE CASCADE,
 UNIQUE(workspace_id,event_id)
);
CREATE INDEX inbox_history ON inbox_messages(thread_id,created_at DESC);
CREATE TABLE inbox_settings (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,revision integer NOT NULL DEFAULT 1,
 replies jsonb NOT NULL DEFAULT '[]', auto_assign uuid REFERENCES memberships(id) ON DELETE SET NULL,
 suggestions boolean NOT NULL DEFAULT true
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['inbox_threads','inbox_messages','inbox_settings'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY inbox_owner ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
CREATE POLICY inbox_editor ON inbox_threads FOR SELECT TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.id=assigned_to AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
CREATE POLICY inbox_draft ON inbox_threads FOR UPDATE TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.id=assigned_to AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
CREATE POLICY inbox_messages_read ON inbox_messages FOR SELECT TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM inbox_threads t WHERE t.id=thread_id AND t.workspace_id=current_workspace()));
CREATE POLICY inbox_settings_read ON inbox_settings FOR SELECT TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
