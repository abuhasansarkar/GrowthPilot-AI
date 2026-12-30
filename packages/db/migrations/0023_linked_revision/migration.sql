-- Wake only posts approved with this version of the article.
CREATE OR REPLACE FUNCTION sync_publications() RETURNS trigger LANGUAGE plpgsql AS $$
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
   FROM reviews r WHERE r.id=p.review_id AND p.workspace_id=NEW.workspace_id AND r.campaign_id=NEW.campaign_id AND r.revision=NEW.revision
   AND (r.snapshot->'article'->>'slot')::int=NEW.slot AND p.status='waiting_dependency' RETURNING p.id,p.due_utc)
  UPDATE outbox o SET next_attempt=ready.due_utc FROM ready WHERE o.publication_id=ready.id AND o.state='ready';
 END IF;
 RETURN NEW;
END $$;
