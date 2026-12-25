CREATE TABLE subscriptions (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,
 provider_state jsonb NOT NULL, entitlement jsonb NOT NULL, sequence integer NOT NULL DEFAULT 0,
 checkout jsonb, deletion_requested timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE billing_events(
 workspace_id uuid NOT NULL REFERENCES workspaces, event_id uuid NOT NULL, sequence integer NOT NULL,
 payload jsonb NOT NULL, outcome text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,event_id), UNIQUE(workspace_id,sequence));
CREATE TABLE usage_ledger(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces,
 cycle text NOT NULL, units integer NOT NULL CHECK(units>0), reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX usage_cycle ON usage_ledger(workspace_id,cycle);
DO $$
DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['subscriptions','billing_events','usage_ledger'] LOOP
EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
EXECUTE format('CREATE POLICY billing_owner ON %I TO gp_runtime USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
EXECUTE format('GRANT SELECT,INSERT ON %I TO gp_runtime',t);
END LOOP;
END $$;
GRANT UPDATE ON subscriptions,billing_events TO gp_runtime;
CREATE POLICY scoped_usage ON usage_ledger TO gp_runtime USING (workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND m.role='editor'));
CREATE FUNCTION workspace_entitlement() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
SELECT entitlement FROM subscriptions WHERE workspace_id=current_workspace()
$$;
REVOKE ALL ON FUNCTION workspace_entitlement() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workspace_entitlement() TO gp_runtime;
