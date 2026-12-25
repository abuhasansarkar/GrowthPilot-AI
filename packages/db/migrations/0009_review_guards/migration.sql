CREATE FUNCTION invalidate_reviews() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE campaign uuid;
BEGIN
 IF TG_TABLE_NAME='campaigns' THEN campaign:=NEW.id; ELSE campaign:=NEW.campaign_id; END IF;
 IF EXISTS(SELECT FROM reviews WHERE workspace_id=NEW.workspace_id AND campaign_id=campaign AND delivery->>'status'='sending') THEN
 RAISE EXCEPTION 'Delivery in progress'; END IF;
 UPDATE reviews SET state='superseded',version=version+1,updated_at=now(),
 history=history||jsonb_build_array(jsonb_build_object('action','superseded','actor',current_setting('app.actor',true),'at',now(),'id',gen_random_uuid(),'text','New revision','parent',null))
 WHERE workspace_id=NEW.workspace_id AND campaign_id=campaign AND state IN ('in_review','approved') AND (delivery->>'status') IS DISTINCT FROM 'published';
 RETURN NEW;
END $$;
CREATE TRIGGER new_content AFTER INSERT ON studio_versions FOR EACH ROW EXECUTE FUNCTION invalidate_reviews();
CREATE TRIGGER changed_campaign AFTER UPDATE OF revision ON campaigns FOR EACH ROW EXECUTE FUNCTION invalidate_reviews();
CREATE POLICY assigned_image ON studio_assets FOR SELECT TO gp_runtime USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM reviews r WHERE r.workspace_id=studio_assets.workspace_id AND r.campaign_id=studio_assets.campaign_id AND (r.snapshot->'item'->'assetIds') ? studio_assets.id::text));
