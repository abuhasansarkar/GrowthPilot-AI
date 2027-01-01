-- One trial for each account. It is kept apart from the workspaces, so deleting
-- one never brings the trial back. The app can add a row and change none.
CREATE TABLE trials(
 user_id text PRIMARY KEY REFERENCES "user"(id),
 started_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE trials FORCE ROW LEVEL SECURITY;
CREATE POLICY own_trial ON trials TO gp_runtime USING(user_id=current_setting('app.actor',true));
GRANT SELECT,INSERT ON trials TO gp_runtime;
-- Everybody who owns a workspace today has had a trial. Running ones go on.
INSERT INTO trials(user_id,started_at)
 SELECT m.user_id,min(w.created_at) FROM memberships m JOIN workspaces w USING(workspace_id)
 WHERE m.role='owner' GROUP BY m.user_id;
-- The plans of all workspaces that the signed-in person owns. Row security shows
-- one workspace at a time, and this question is about the account.
CREATE FUNCTION owned_plans() RETURNS TABLE(id uuid,name text,state jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT w.workspace_id,w.name,s.entitlement FROM memberships m JOIN workspaces w USING(workspace_id) LEFT JOIN subscriptions s USING(workspace_id)
 WHERE m.role='owner' AND m.user_id=nullif(current_setting('app.actor',true),'') ORDER BY w.created_at
$$;
REVOKE ALL ON FUNCTION owned_plans() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owned_plans() TO gp_runtime;
