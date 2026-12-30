-- One connected account per network. The tokens are encrypted by the app.
CREATE TABLE channel_connections(
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 network text NOT NULL CHECK(network IN ('instagram','linkedin','google','threads','pinterest')),
 actor text NOT NULL REFERENCES "user"(id),
 account_id text, account_name text, options jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(options)='array'),
 secret text, health text NOT NULL, expires_at timestamptz, renew_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,network), CHECK((account_id IS NULL)=(account_name IS NULL))
);
ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_scope ON channel_connections TO gp_runtime USING(
 workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
 AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT SELECT,INSERT,UPDATE ON channel_connections TO gp_runtime;
-- The worker learns only which connections need a new token. It opens each one as its owner.
CREATE FUNCTION channel_renewals() RETURNS TABLE(workspace uuid,network text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT c.workspace_id,c.network FROM channel_connections c
 WHERE c.secret IS NOT NULL AND c.health='Healthy' AND c.renew_at<now() ORDER BY c.renew_at LIMIT 50
$$;
REVOKE ALL ON FUNCTION channel_renewals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION channel_renewals() TO gp_runtime;
