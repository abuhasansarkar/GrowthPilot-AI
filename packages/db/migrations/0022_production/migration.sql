-- A workspace connects its own verified WordPress site. The login is encrypted by the app.
CREATE TABLE wordpress_connections(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,
 actor text NOT NULL REFERENCES "user"(id),
 site text NOT NULL CHECK(site ~ '^https://[^/]+$'),
 secret text, catalog jsonb NOT NULL, health text NOT NULL,
 revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE wordpress_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE wordpress_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY wordpress_owner ON wordpress_connections TO gp_runtime USING (
 workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
 AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT SELECT,INSERT,UPDATE ON wordpress_connections TO gp_runtime;

-- Requests made before this migration have no date, so they are never erased automatically.
ALTER TABLE subscriptions ADD COLUMN erase_after timestamptz;
CREATE TABLE erasures(
 workspace_id uuid PRIMARY KEY, requested_at timestamptz NOT NULL,
 erased_at timestamptz NOT NULL DEFAULT now(), invoices jsonb NOT NULL);
ALTER TABLE erasures ENABLE ROW LEVEL SECURITY;

-- The last owner may go only together with the workspace itself.
CREATE OR REPLACE FUNCTION require_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT FROM workspaces WHERE workspace_id=OLD.workspace_id)
   AND NOT EXISTS(SELECT 1 FROM memberships WHERE workspace_id=OLD.workspace_id AND role='owner')
  THEN RAISE EXCEPTION 'Workspace must retain an owner'; END IF;
  RETURN NULL;
END $$;
ALTER FUNCTION require_owner() SECURITY DEFINER SET search_path=public,pg_temp;

CREATE FUNCTION erase_rows(ws uuid) RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE t text; blocked int; org uuid;
BEGIN
 SELECT organization_id INTO org FROM workspaces WHERE workspace_id=ws;
 -- Children first. Each pass removes the tables that nothing refers to any more.
 FOR pass IN 1..12 LOOP
  blocked:=0;
  FOR t IN SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables b USING(table_schema,table_name)
   WHERE c.table_schema='public' AND c.column_name='workspace_id' AND b.table_type='BASE TABLE'
   AND c.table_name NOT IN ('workspaces','erasures') ORDER BY 1 LOOP
   BEGIN
    EXECUTE format('DELETE FROM %I WHERE workspace_id=$1',t) USING ws;
   EXCEPTION WHEN foreign_key_violation THEN blocked:=blocked+1;
   END;
  END LOOP;
  EXIT WHEN blocked=0;
 END LOOP;
 DELETE FROM workspaces WHERE workspace_id=ws;
 DELETE FROM organizations o WHERE o.id=org AND NOT EXISTS(SELECT FROM workspaces w WHERE w.organization_id=o.id);
END $$;
REVOKE ALL ON FUNCTION erase_rows(uuid) FROM PUBLIC;

-- Called every hour by the worker. It can only act on dates that have already passed.
CREATE FUNCTION maintain() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r record; gone uuid[]:='{}'; invites int; old int;
BEGIN
 IF NOT pg_try_advisory_xact_lock(724001) THEN RETURN NULL; END IF;
 FOR r IN SELECT workspace_id,deletion_requested FROM subscriptions
  WHERE deletion_requested IS NOT NULL AND erase_after<now() LIMIT 20 LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(r.workspace_id::text,0));
  -- The owner may have withdrawn the request while this waited.
  CONTINUE WHEN NOT EXISTS(SELECT FROM subscriptions s WHERE s.workspace_id=r.workspace_id
   AND s.deletion_requested IS NOT NULL AND s.erase_after<now());
  -- Invoices stay for bookkeeping. They hold no names or content.
  INSERT INTO erasures(workspace_id,requested_at,invoices)
   SELECT r.workspace_id,r.deletion_requested,coalesce(jsonb_agg(b.payload->'invoice') FILTER (WHERE b.payload->'invoice'<>'null'),'[]')
   FROM billing_events b WHERE b.workspace_id=r.workspace_id;
  PERFORM erase_rows(r.workspace_id);
  gone:=gone||r.workspace_id;
 END LOOP;
 DELETE FROM invitations WHERE expires_at<now()-interval '7 days';
 GET DIAGNOSTICS invites=ROW_COUNT;
 DELETE FROM "session" WHERE "expiresAt"<now();
 GET DIAGNOSTICS old=ROW_COUNT;
 DELETE FROM verification WHERE "expiresAt"<now()-interval '1 day';
 RETURN jsonb_build_object('erased',gone,'invitations',invites,'sessions',old);
END $$;

-- Run after a restore, so a backup never brings an erased workspace back.
CREATE FUNCTION repeat_erasures(ids uuid[]) RETURNS int LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE i uuid; n int:=0;
BEGIN
 FOREACH i IN ARRAY ids LOOP
  IF EXISTS(SELECT FROM workspaces WHERE workspace_id=i) THEN PERFORM erase_rows(i); n:=n+1; END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION repeat_erasures(uuid[]) FROM PUBLIC;

-- Sign-in data goes. The empty record stays, because shared history still refers to it.
CREATE FUNCTION close_account() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me text:=nullif(current_setting('app.actor',true),'');
BEGIN
 IF me IS NULL OR EXISTS(SELECT FROM memberships WHERE user_id=me AND role='owner') THEN RETURN false; END IF;
 DELETE FROM notices WHERE user_id=me;
 DELETE FROM notification_preferences WHERE user_id=me;
 DELETE FROM memberships WHERE user_id=me;
 DELETE FROM verification WHERE identifier=(SELECT email FROM "user" WHERE id=me) OR value=me;
 DELETE FROM "session" WHERE "userId"=me;
 DELETE FROM account WHERE "userId"=me;
 DELETE FROM "twoFactor" WHERE "userId"=me;
 UPDATE "user" SET name='Deleted user',email='deleted-'||gen_random_uuid()||'@deleted.invalid',image=NULL,
  "emailVerified"=false,"twoFactorEnabled"=NULL,"updatedAt"=now() WHERE id=me;
 RETURN true;
END $$;
CREATE FUNCTION invited(address text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM invitations WHERE email=lower(address) AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now())
$$;
-- Totals for monitoring, without names or content.
CREATE FUNCTION ops_snapshot() RETURNS TABLE(lag int,uncertain int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT max(extract(epoch FROM now()-next_attempt)) FROM outbox WHERE state='ready' OR (state='leased' AND lease_until<now())),0)::int,
  (SELECT count(*)::int FROM publications WHERE status='uncertain')
$$;
REVOKE ALL ON FUNCTION maintain(),close_account(),invited(text),ops_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION maintain(),close_account(),invited(text),ops_snapshot() TO gp_runtime;
