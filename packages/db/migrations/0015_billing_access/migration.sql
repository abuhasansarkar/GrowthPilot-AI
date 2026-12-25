CREATE OR REPLACE FUNCTION workspace_entitlement() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT entitlement FROM subscriptions
  WHERE workspace_id=current_workspace()
    AND EXISTS (SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
                AND m.user_id=current_setting('app.actor',true))
$$;
REVOKE UPDATE ON billing_events FROM gp_runtime;
