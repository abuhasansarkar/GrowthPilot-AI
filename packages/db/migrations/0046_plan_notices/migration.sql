ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead','ask','waiting','client_report','google','news','plan'));
-- One task for each workspace tells the owner before and when its plan ends.
-- The worker knows the dates, so the first look only has to come early enough.
CREATE FUNCTION watch_trial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO automation_queue(workspace_id,kind,subject,next_at) VALUES(NEW.workspace_id,'plan','plan',now()+interval '1 day')
  ON CONFLICT(workspace_id,kind,subject) DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER watch_trial AFTER INSERT ON memberships FOR EACH ROW WHEN (NEW.role='owner') EXECUTE FUNCTION watch_trial();
-- Every change of a plan is looked at again right away.
CREATE FUNCTION watch_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO automation_queue(workspace_id,kind,subject) VALUES(NEW.workspace_id,'plan','plan')
  ON CONFLICT(workspace_id,kind,subject) DO UPDATE SET next_at=now(),lease_token=NULL,lease_until=NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER watch_plan AFTER INSERT OR UPDATE OF entitlement,deletion_requested ON subscriptions FOR EACH ROW EXECUTE FUNCTION watch_plan();
-- Only plans that still run. Nobody gets a message about one that ended long ago.
INSERT INTO automation_queue(workspace_id,kind,subject)
 SELECT w.workspace_id,'plan','plan' FROM workspaces w LEFT JOIN subscriptions s USING(workspace_id)
 WHERE EXISTS(SELECT FROM memberships m WHERE m.workspace_id=w.workspace_id AND m.role='owner')
  AND CASE WHEN s.workspace_id IS NULL THEN w.created_at>now()-interval '7 days'
  ELSE s.deletion_requested IS NULL AND to_timestamp((s.entitlement->>'end')::numeric/1000)>now() END
 ON CONFLICT DO NOTHING;
