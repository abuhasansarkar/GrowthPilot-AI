-- Posts that wait for a decision: a reminder, and a second person who takes over.
ALTER TABLE workspace_settings
 ADD COLUMN remind_days integer DEFAULT 2 CHECK(remind_days BETWEEN 1 AND 14),
 ADD COLUMN backup_reviewer uuid,
 ADD COLUMN backup_days integer NOT NULL DEFAULT 4 CHECK(backup_days BETWEEN 1 AND 30);
ALTER TABLE reviews ADD COLUMN reminded_at timestamptz, ADD COLUMN escalated_at timestamptz;
GRANT UPDATE(reminded_at,escalated_at) ON reviews TO gp_runtime;
-- Only the owner gives an open post to somebody else. Approved posts keep their approver.
CREATE FUNCTION hand_over_review(target uuid,seat uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ws uuid:=current_workspace(); me text:=current_setting('app.actor',true); person text; label text;
BEGIN
 IF NOT EXISTS(SELECT FROM memberships WHERE workspace_id=ws AND user_id=me AND role='owner') THEN RETURN false; END IF;
 SELECT user_id INTO person FROM memberships WHERE workspace_id=ws AND id=seat AND role IN ('owner','reviewer');
 IF person IS NULL THEN RETURN false; END IF;
 UPDATE reviews SET reviewer=seat,reminded_at=NULL,escalated_at=NULL,version=version+1,updated_at=now(),
  history=history||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'actor',me,'action','handed_over','text','','parent',NULL,
   'at',to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
  WHERE workspace_id=ws AND id=target AND state='in_review' AND reviewer<>seat
  RETURNING snapshot->'item'->>'title' INTO label;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM notify_members(ws,ARRAY[person],'review_handed',label,target);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION hand_over_review(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hand_over_review(uuid,uuid) TO gp_runtime;
-- One task for each workspace looks at its open posts once a day.
CREATE FUNCTION watch_reviews() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO automation_queue(workspace_id,kind,subject,next_at) VALUES(NEW.workspace_id,'waiting','reviews',now()+interval '1 day')
  ON CONFLICT(workspace_id,kind,subject) DO UPDATE SET next_at=least(automation_queue.next_at,EXCLUDED.next_at);
 RETURN NEW;
END $$;
CREATE TRIGGER watch_reviews AFTER INSERT ON reviews FOR EACH ROW EXECUTE FUNCTION watch_reviews();

-- A report that goes to the client every week.
CREATE TABLE client_report_plans(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL, weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 clock text NOT NULL, timezone text NOT NULL, note text NOT NULL DEFAULT '', sales boolean NOT NULL DEFAULT false,
 next_at timestamptz, sent_at timestamptz, issue text,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE TABLE client_report_people(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 email text NOT NULL, added_at timestamptz NOT NULL DEFAULT now(),
 -- The person pressed stop. The address stays, so nobody can add it again.
 stopped_at timestamptz,
 stop_token text NOT NULL DEFAULT replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') CHECK(stop_token ~ '^[0-9a-f]{64}$'),
 -- The report that waits for this person, and how often sending failed.
 report uuid, attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
 UNIQUE(workspace_id,email), UNIQUE(workspace_id,id),
 FOREIGN KEY(workspace_id,report) REFERENCES client_reports(workspace_id,id)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['client_report_plans','client_report_people'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON client_report_plans TO gp_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON client_report_people TO gp_runtime;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead','ask','waiting','client_report'));
-- Posts that were already open get their first look tomorrow.
INSERT INTO automation_queue(workspace_id,kind,subject,next_at)
 SELECT DISTINCT workspace_id,'waiting','reviews',now()+interval '1 day' FROM reviews WHERE state='in_review'
 ON CONFLICT DO NOTHING;
