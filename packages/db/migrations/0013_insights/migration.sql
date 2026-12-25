ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','rule','batch','insights'));
-- One link per reviewed version. The parameters are part of the approved snapshot.
CREATE TABLE tracking_links(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 review_id uuid NOT NULL,campaign_id uuid NOT NULL,campaign_label text NOT NULL,channel text NOT NULL,title text NOT NULL,
 url text NOT NULL,utm_source text NOT NULL,utm_medium text NOT NULL,utm_campaign text NOT NULL,code text NOT NULL,
 published_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id),UNIQUE(workspace_id,review_id),UNIQUE(workspace_id,code),
 FOREIGN KEY(workspace_id,review_id) REFERENCES reviews(workspace_id,id));
CREATE TABLE event_keys(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,version integer NOT NULL DEFAULT 1,
 last_event_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now());
-- No form content is accepted. A visitor hash exists only with consent and is cleared after eight days.
CREATE TABLE conversion_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 source_event_id text NOT NULL,type text NOT NULL CHECK(type IN ('click','form_success')),digest text NOT NULL,
 occurred_at timestamptz NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),
 consent boolean NOT NULL,visitor text,link_id uuid,assists uuid[] NOT NULL DEFAULT '{}',reason text,
 simulated boolean NOT NULL DEFAULT false,
 CHECK(consent OR visitor IS NULL),CHECK(type='click' OR consent OR link_id IS NULL),
 UNIQUE(workspace_id,source_event_id),
 FOREIGN KEY(workspace_id,link_id) REFERENCES tracking_links(workspace_id,id));
CREATE INDEX conversion_time ON conversion_events(workspace_id,type,occurred_at);
CREATE INDEX conversion_visitor ON conversion_events(workspace_id,visitor,occurred_at) WHERE visitor IS NOT NULL;
CREATE TABLE search_connections(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,actor text NOT NULL REFERENCES "user"(id),
 simulated boolean NOT NULL,property text NOT NULL,secret text,
 status text NOT NULL CHECK(status IN ('connected','revoked','disconnected')),reason text,
 cursor date,until date,last_sync_at timestamptz,last_date date,
 revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE metric_daily(
 workspace_id uuid NOT NULL REFERENCES workspaces,property text NOT NULL,date date NOT NULL,
 grain text NOT NULL CHECK(grain IN ('total','page','query')),key text NOT NULL,key_hash text NOT NULL,
 clicks integer NOT NULL CHECK(clicks>=0),impressions integer NOT NULL CHECK(impressions>=0),position double precision NOT NULL,
 PRIMARY KEY(workspace_id,property,grain,date,key_hash));
CREATE TABLE reports(
 workspace_id uuid NOT NULL REFERENCES workspaces,week date NOT NULL,data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,week));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['tracking_links','event_keys','conversion_events','search_connections','metric_daily','reports'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_write ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['tracking_links','conversion_events','metric_daily','reports'] LOOP
  EXECUTE format('CREATE POLICY report_read ON %I FOR SELECT TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role IN (''editor'',''viewer'')))',t);
 END LOOP;
END $$;
CREATE POLICY editor_links ON tracking_links FOR INSERT TO gp_runtime WITH CHECK(workspace_id=current_workspace() AND EXISTS(
 SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
GRANT SELECT,INSERT ON tracking_links,conversion_events,reports TO gp_runtime;
GRANT UPDATE(published_at) ON tracking_links TO gp_runtime;
GRANT UPDATE(visitor) ON conversion_events TO gp_runtime;
GRANT SELECT,INSERT,UPDATE ON event_keys,search_connections TO gp_runtime;
GRANT SELECT,INSERT,DELETE ON metric_daily TO gp_runtime;
CREATE FUNCTION track_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t jsonb:=NEW.snapshot->'tracking';
BEGIN
 IF TG_OP='INSERT' THEN
  IF t IS NOT NULL THEN
   INSERT INTO tracking_links(workspace_id,review_id,campaign_id,campaign_label,channel,title,url,utm_source,utm_medium,utm_campaign,code)
    SELECT NEW.workspace_id,NEW.id,NEW.campaign_id,coalesce(c.snapshot->'plan'->>'service','Campaign')||' / '||coalesce(c.snapshot->'brief'->>'start',''),
     NEW.snapshot->'item'->>'channel',NEW.snapshot->'item'->>'title',NEW.snapshot->'item'->>'cta',
     t->>'utm_source',t->>'utm_medium',t->>'utm_campaign',t->>'utm_content'
    FROM campaigns c WHERE c.workspace_id=NEW.workspace_id AND c.id=NEW.campaign_id;
  END IF;
 ELSIF NEW.delivery->>'status'='published' AND OLD.delivery->>'status' IS DISTINCT FROM 'published' THEN
  UPDATE tracking_links SET published_at=now() WHERE workspace_id=NEW.workspace_id AND review_id=NEW.id AND published_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER track_review AFTER INSERT OR UPDATE OF delivery ON reviews FOR EACH ROW EXECUTE FUNCTION track_review();
