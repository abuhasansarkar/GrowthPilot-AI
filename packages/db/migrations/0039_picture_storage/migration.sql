-- A picture is either in the database or in the private bucket, never in both.
ALTER TABLE studio_assets ALTER COLUMN image DROP NOT NULL,
 ADD COLUMN object_key text UNIQUE,
 ADD COLUMN digest text;
ALTER TABLE studio_assets ADD CONSTRAINT studio_assets_place CHECK(
 (image IS NOT NULL AND object_key IS NULL AND digest IS NULL) OR
 (image IS NULL AND object_key IS NOT NULL AND digest IS NOT NULL AND digest ~ '^[0-9a-f]{64}$'
  AND starts_with(object_key,'media/'||workspace_id||'/')));

-- Files that have to leave the bucket after their date. It holds random names only
-- and outlives an erased workspace, so its files can still be removed.
CREATE TABLE media_removals(
 object_key text PRIMARY KEY CHECK(object_key ~ '^media/[0-9a-f-]{36}/[0-9a-f-]{36}$'),
 due timestamptz NOT NULL);
CREATE INDEX media_removals_due ON media_removals(due);
ALTER TABLE media_removals ENABLE ROW LEVEL SECURITY;

-- Written down before an upload. If the upload is never finished, the file goes after a day.
CREATE FUNCTION plan_media(name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF current_workspace() IS NULL OR name IS NULL OR NOT starts_with(name,'media/'||current_workspace()||'/')
  THEN RAISE EXCEPTION 'Wrong media name'; END IF;
 INSERT INTO media_removals(object_key,due) VALUES(name,now()+interval '1 day');
END $$;
CREATE FUNCTION use_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM media_removals WHERE object_key=NEW.object_key AND due>now();
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown media name'; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION drop_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 INSERT INTO media_removals(object_key,due) VALUES(OLD.object_key,now()+TG_ARGV[0]::interval)
  ON CONFLICT(object_key) DO UPDATE SET due=least(media_removals.due,EXCLUDED.due);
 RETURN NULL;
END $$;
CREATE TRIGGER use_media AFTER INSERT OR UPDATE OF object_key ON studio_assets
 FOR EACH ROW WHEN (NEW.object_key IS NOT NULL) EXECUTE FUNCTION use_media();
CREATE TRIGGER drop_media AFTER DELETE ON studio_assets
 FOR EACH ROW WHEN (OLD.object_key IS NOT NULL) EXECUTE FUNCTION drop_media('0');
-- A backup of the last weeks may still point to a file that moved back to the database.
CREATE TRIGGER keep_media AFTER UPDATE OF object_key ON studio_assets
 FOR EACH ROW WHEN (OLD.object_key IS NOT NULL AND OLD.object_key IS DISTINCT FROM NEW.object_key)
 EXECUTE FUNCTION drop_media('35 days');

-- Used every hour by the worker.
CREATE FUNCTION media_due() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT r.object_key FROM media_removals r WHERE r.due<now()
  AND NOT EXISTS(SELECT FROM studio_assets a WHERE a.object_key=r.object_key) ORDER BY r.due LIMIT 100
$$;
CREATE FUNCTION media_removed(names text[]) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 DELETE FROM media_removals WHERE object_key=ANY(names) AND due<now()
$$;
REVOKE ALL ON FUNCTION plan_media(text),use_media(),drop_media(),media_due(),media_removed(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_media(text),media_due(),media_removed(text[]) TO gp_runtime;
