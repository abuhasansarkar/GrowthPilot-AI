-- Answers to Google reviews. Google keeps the reviews. This is the record of who answered.
CREATE TABLE google_replies(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL,
 review text NOT NULL CHECK(length(review) BETWEEN 1 AND 400),
 -- Null when the answer was taken down.
 body text CHECK(octet_length(body) BETWEEN 1 AND 4096),
 simulated boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 -- Null until Google confirmed it.
 sent_at timestamptz
);
CREATE INDEX google_replies_recent ON google_replies(workspace_id,created_at DESC);
ALTER TABLE google_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_replies FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_scope ON google_replies TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT SELECT,INSERT,UPDATE ON google_replies TO gp_runtime;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead','ask','waiting','client_report','google'));
-- A connected profile is looked at a few times a day for new reviews.
CREATE FUNCTION watch_google() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO automation_queue(workspace_id,kind,subject,next_at) VALUES(NEW.workspace_id,'google','reviews',now()+interval '5 minutes')
  ON CONFLICT(workspace_id,kind,subject) DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER watch_google AFTER INSERT OR UPDATE OF account_id,health ON channel_connections FOR EACH ROW
 WHEN (NEW.network='google' AND NEW.account_id IS NOT NULL AND NEW.health='Healthy') EXECUTE FUNCTION watch_google();
INSERT INTO automation_queue(workspace_id,kind,subject)
 SELECT workspace_id,'google','reviews' FROM channel_connections WHERE network='google' AND account_id IS NOT NULL AND health='Healthy'
 ON CONFLICT DO NOTHING;
