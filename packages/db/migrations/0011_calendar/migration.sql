ALTER TABLE reviews ADD CONSTRAINT reviews_scope UNIQUE(workspace_id,id);
CREATE TABLE publications(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 review_id uuid NOT NULL,actor text NOT NULL REFERENCES "user"(id),
 status text NOT NULL CHECK(status IN ('waiting_approval','waiting_dependency','scheduled','sending','confirmed','resolved','failed','uncertain','blocked','cancelled')),
 local text NOT NULL,timezone text NOT NULL,due_utc timestamptz NOT NULL,
 reason text,receipt jsonb,attempt uuid,history jsonb NOT NULL DEFAULT '[]',revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,review_id),UNIQUE(workspace_id,id),
 FOREIGN KEY(workspace_id,review_id) REFERENCES reviews(workspace_id,id));
CREATE INDEX publications_due ON publications(workspace_id,due_utc);
CREATE INDEX publications_status ON publications(status,due_utc);
-- Dispatch rows carry identifiers and timing only.
CREATE TABLE outbox(
 publication_id uuid PRIMARY KEY,workspace_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('held','ready','leased','done','dead')),
 next_attempt timestamptz NOT NULL,attempts integer NOT NULL DEFAULT 0,
 lease_token uuid,lease_until timestamptz,UNIQUE(workspace_id,publication_id),
 FOREIGN KEY(workspace_id,publication_id) REFERENCES publications(workspace_id,id));
CREATE INDEX outbox_due ON outbox(state,next_attempt);
CREATE TABLE delivery_controls(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,paused boolean NOT NULL DEFAULT false,
 reason text,actor text NOT NULL REFERENCES "user"(id),updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE publications FORCE ROW LEVEL SECURITY;
ALTER TABLE outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE delivery_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_controls FORCE ROW LEVEL SECURITY;
-- Review visibility already limits reviewers to assigned items.
CREATE POLICY publication_scope ON publications TO gp_runtime USING(
 workspace_id=current_workspace() AND EXISTS(SELECT FROM reviews r WHERE r.id=publications.review_id));
CREATE POLICY outbox_scope ON outbox TO gp_runtime USING(
 current_setting('app.dispatcher',true)='on' OR (workspace_id=current_workspace() AND EXISTS(
 SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role<>'viewer')));
CREATE POLICY controls_scope ON delivery_controls TO gp_runtime USING(
 workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true)));
GRANT SELECT,INSERT,UPDATE ON publications,outbox,delivery_controls TO gp_runtime;
CREATE FUNCTION sync_publications() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.state='approved' AND NEW.state<>'approved' THEN
  WITH held AS (UPDATE publications SET status='blocked',reason='Approval changed. Review and schedule again.',revision=revision+1,updated_at=now(),
   history=history||jsonb_build_array(jsonb_build_object('at',now(),'action','blocked','text','Approval '||NEW.state))
   WHERE workspace_id=NEW.workspace_id AND review_id=NEW.id AND status IN ('waiting_approval','waiting_dependency','scheduled') RETURNING id)
  UPDATE outbox SET state='done' WHERE publication_id IN (SELECT id FROM held);
 END IF;
 IF NEW.delivery->>'status'='published' AND NEW.delivery->'remote'->>'link' IS NOT NULL AND OLD.delivery->>'status' IS DISTINCT FROM 'published' THEN
  WITH ready AS (UPDATE publications p SET status='scheduled',reason=NULL,revision=p.revision+1,updated_at=now(),
   history=p.history||jsonb_build_array(jsonb_build_object('at',now(),'action','dependency_confirmed','text',''))
   FROM reviews r WHERE r.id=p.review_id AND p.workspace_id=NEW.workspace_id AND r.campaign_id=NEW.campaign_id
   AND (r.snapshot->'article'->>'slot')::int=NEW.slot AND p.status='waiting_dependency' RETURNING p.id,p.due_utc)
  UPDATE outbox o SET next_attempt=ready.due_utc FROM ready WHERE o.publication_id=ready.id AND o.state='ready';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_delivery_sync AFTER UPDATE OF state,delivery ON reviews FOR EACH ROW EXECUTE FUNCTION sync_publications();
