-- One row for each signed-in phone. It goes together with its session.
CREATE TABLE app_devices(
 session_id text PRIMARY KEY REFERENCES "session"(id) ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 60),
 platform text NOT NULL CHECK(platform IN ('ios','android')),
 version text NOT NULL CHECK(length(version) BETWEEN 1 AND 20),
 push_token text UNIQUE CHECK(length(push_token)<=200),
 -- The last message sent, to learn later whether the phone still takes them.
 push_ticket text CHECK(length(push_ticket)<=100),
 pushed_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_devices_user ON app_devices(user_id);
ALTER TABLE app_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY own_device ON app_devices TO gp_runtime USING(user_id=current_setting('app.actor',true));
GRANT SELECT,INSERT,UPDATE,DELETE ON app_devices TO gp_runtime;
-- A phone that changes hands stops receiving messages for its former user.
CREATE FUNCTION claim_push(sid text,address text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM app_devices WHERE session_id=sid AND user_id=current_setting('app.actor',true)) THEN RETURN false; END IF;
 UPDATE app_devices SET push_token=NULL,push_ticket=NULL WHERE push_token=address AND session_id<>sid;
 UPDATE app_devices SET push_ticket=CASE WHEN push_token=address THEN push_ticket END,push_token=address,updated_at=now() WHERE session_id=sid;
 RETURN true;
END $$;
-- Tells only whether somebody can be reached, not where.
CREATE FUNCTION has_phone(person text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM app_devices d JOIN "session" s ON s.id=d.session_id WHERE d.user_id=person AND d.push_token IS NOT NULL AND s."expiresAt">now())
$$;
REVOKE ALL ON FUNCTION claim_push(text,text),has_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_push(text,text),has_phone(text) TO gp_runtime;
ALTER TABLE notices ADD COLUMN pushed_at timestamptz;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing'));
CREATE OR REPLACE FUNCTION notify_members(ws uuid,people text[],what text,label text,ref uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE me text:=CASE WHEN current_setting('app.system',true)='on' THEN '' ELSE coalesce(current_setting('app.actor',true),'') END;
BEGIN
 INSERT INTO notices(workspace_id,user_id,kind,title,review_id)
  SELECT ws,m.user_id,what,left(coalesce(label,'Untitled'),200),ref FROM memberships m
  WHERE m.workspace_id=ws AND m.user_id=ANY(people) AND m.user_id<>me;
 INSERT INTO automation_queue(workspace_id,kind,subject)
  SELECT ws,k.kind,m.user_id FROM memberships m CROSS JOIN (VALUES('notify'),('push')) k(kind)
  WHERE m.workspace_id=ws AND m.user_id=ANY(people) AND m.user_id<>me AND (k.kind='notify' OR has_phone(m.user_id))
  ON CONFLICT(workspace_id,kind,subject) DO UPDATE SET next_at=now(),lease_token=NULL,lease_until=NULL;
END $$;
