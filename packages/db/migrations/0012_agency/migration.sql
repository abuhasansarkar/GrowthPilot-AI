CREATE TABLE notices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 user_id text NOT NULL REFERENCES "user"(id),kind text NOT NULL,title text NOT NULL,review_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz,emailed_at timestamptz);
CREATE INDEX notices_recent ON notices(workspace_id,user_id,created_at DESC);
CREATE TABLE notification_preferences(
 workspace_id uuid NOT NULL REFERENCES workspaces,user_id text NOT NULL REFERENCES "user"(id),
 mode text NOT NULL CHECK(mode IN ('off','instant','daily')),digest text NOT NULL,
 quiet_start text NOT NULL,quiet_end text NOT NULL,timezone text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,user_id));
CREATE TABLE workspace_settings(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,default_reviewer uuid,updated_at timestamptz NOT NULL DEFAULT now());
-- The owner authorizes these exact snapshots, never future versions.
CREATE TABLE batches(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 actor text NOT NULL REFERENCES "user"(id),name text NOT NULL,
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','revoked')),
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id));
CREATE TABLE batch_items(
 batch_id uuid NOT NULL,workspace_id uuid NOT NULL,review_id uuid NOT NULL,hash text NOT NULL,reason text,
 PRIMARY KEY(batch_id,review_id),
 FOREIGN KEY(workspace_id,batch_id) REFERENCES batches(workspace_id,id),
 FOREIGN KEY(workspace_id,review_id) REFERENCES reviews(workspace_id,id));
CREATE INDEX batch_review ON batch_items(workspace_id,review_id);
CREATE TABLE rules(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 actor text NOT NULL REFERENCES "user"(id),campaign_id uuid NOT NULL,reviewer uuid NOT NULL,
 weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),time text NOT NULL,timezone text NOT NULL,
 monthly_cap integer NOT NULL CHECK(monthly_cap BETWEEN 1 AND 100),
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','revoked')),reason text,
 next_run timestamptz NOT NULL,revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id),FOREIGN KEY(workspace_id,campaign_id) REFERENCES campaigns(workspace_id,id));
CREATE TABLE rule_runs(
 rule_id uuid NOT NULL,workspace_id uuid NOT NULL,occurrence timestamptz NOT NULL,month text NOT NULL,
 created integer NOT NULL,reason text,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(rule_id,occurrence),FOREIGN KEY(workspace_id,rule_id) REFERENCES rules(workspace_id,id));
-- Identifiers and timing only, so the dispatcher never sees content.
CREATE TABLE automation_queue(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 kind text NOT NULL CHECK(kind IN ('notify','rule','batch')),subject text NOT NULL,
 next_at timestamptz NOT NULL DEFAULT now(),lease_token uuid,lease_until timestamptz,
 UNIQUE(workspace_id,kind,subject));
CREATE INDEX automation_due ON automation_queue(next_at);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['notices','notification_preferences','workspace_settings','batches','batch_items','rules','rule_runs','automation_queue'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['workspace_settings','batches','batch_items'] LOOP
  EXECUTE format('CREATE POLICY team_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role<>''viewer''))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['rules','rule_runs'] LOOP
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
GRANT DELETE ON automation_queue TO gp_runtime;
-- People read only their own notices while they are members. The system reads them to send mail.
CREATE POLICY own_notices ON notices TO gp_runtime USING(
 workspace_id=current_workspace() AND (user_id=current_setting('app.actor',true) OR current_setting('app.system',true)='on')
 AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=notices.user_id))
 WITH CHECK(workspace_id=current_workspace());
CREATE POLICY own_preferences ON notification_preferences TO gp_runtime USING(
 workspace_id=current_workspace() AND (user_id=current_setting('app.actor',true) OR current_setting('app.system',true)='on')
 AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=notification_preferences.user_id));
CREATE POLICY queue_scope ON automation_queue TO gp_runtime USING(
 current_setting('app.dispatcher',true)='on' OR (workspace_id=current_workspace() AND EXISTS(
 SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true))));
CREATE FUNCTION notify_members(ws uuid,people text[],what text,label text,ref uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE me text:=CASE WHEN current_setting('app.system',true)='on' THEN '' ELSE coalesce(current_setting('app.actor',true),'') END;
BEGIN
 INSERT INTO notices(workspace_id,user_id,kind,title,review_id)
  SELECT ws,m.user_id,what,left(coalesce(label,'Untitled'),200),ref FROM memberships m
  WHERE m.workspace_id=ws AND m.user_id=ANY(people) AND m.user_id<>me;
 INSERT INTO automation_queue(workspace_id,kind,subject)
  SELECT ws,'notify',m.user_id FROM memberships m WHERE m.workspace_id=ws AND m.user_id=ANY(people) AND m.user_id<>me
  ON CONFLICT(workspace_id,kind,subject) DO UPDATE SET next_at=now(),lease_token=NULL,lease_until=NULL;
END $$;
CREATE FUNCTION review_notices() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE label text:=NEW.snapshot->'item'->>'title'; author text:=NEW.history->0->>'actor'; client text; boss text;
BEGIN
 SELECT user_id INTO client FROM memberships WHERE id=NEW.reviewer AND workspace_id=NEW.workspace_id;
 SELECT user_id INTO boss FROM memberships WHERE role='owner' AND workspace_id=NEW.workspace_id;
 IF TG_OP='INSERT' THEN
  PERFORM notify_members(NEW.workspace_id,ARRAY[client],'review_requested',label,NEW.id);
  RETURN NEW;
 END IF;
 IF NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('changes_requested','approved','rejected','revoked') THEN
  PERFORM notify_members(NEW.workspace_id,ARRAY[author,boss],NEW.state,label,NEW.id);
 END IF;
 IF jsonb_array_length(NEW.history)>jsonb_array_length(OLD.history) AND NEW.history->-1->>'action'='comment' THEN
  PERFORM notify_members(NEW.workspace_id,ARRAY[author,boss,client],'comment',label,NEW.id);
 END IF;
 IF NEW.state='approved' AND OLD.state<>'approved' THEN
  INSERT INTO automation_queue(workspace_id,kind,subject)
   SELECT DISTINCT NEW.workspace_id,'batch',NEW.id::text FROM batch_items i JOIN batches b ON b.id=i.batch_id
   WHERE i.review_id=NEW.id AND i.workspace_id=NEW.workspace_id AND b.state<>'revoked'
   ON CONFLICT(workspace_id,kind,subject) DO UPDATE SET next_at=now(),lease_token=NULL,lease_until=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_notices AFTER INSERT OR UPDATE OF state,history ON reviews FOR EACH ROW EXECUTE FUNCTION review_notices();
CREATE FUNCTION publication_notices() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE label text; client text; boss text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
 IF NEW.status NOT IN ('waiting_approval','confirmed','failed','blocked','uncertain') THEN RETURN NEW; END IF;
 SELECT r.snapshot->'item'->>'title',m.user_id INTO label,client FROM reviews r LEFT JOIN memberships m ON m.id=r.reviewer WHERE r.id=NEW.review_id;
 SELECT user_id INTO boss FROM memberships WHERE role='owner' AND workspace_id=NEW.workspace_id;
 PERFORM notify_members(NEW.workspace_id,ARRAY[CASE WHEN NEW.status='waiting_approval' THEN client ELSE boss END],
  CASE WHEN NEW.status='waiting_approval' THEN 'time_requested' ELSE 'delivery_'||NEW.status END,label,NEW.review_id);
 RETURN NEW;
END $$;
CREATE TRIGGER publication_notices AFTER INSERT OR UPDATE OF status ON publications FOR EACH ROW EXECUTE FUNCTION publication_notices();
