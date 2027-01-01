-- The address where customers review the business, and who was asked for one.
CREATE TABLE review_setup(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 link text NOT NULL CHECK(link ~ '^https://' AND length(link)<=500),
 message text NOT NULL CHECK(length(message) BETWEEN 1 AND 600),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- No names here. They stay with the request or the customer, where they can be erased.
CREATE TABLE review_asks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 request uuid, customer uuid,
 state text NOT NULL CHECK(state IN ('asked','reminded','refused')),
 asked_at timestamptz NOT NULL DEFAULT now(), reminded_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(workspace_id,id), UNIQUE(workspace_id,request), UNIQUE(workspace_id,customer),
 CHECK(num_nonnulls(request,customer)>0),
 CHECK((state='reminded')=(reminded_at IS NOT NULL)),
 FOREIGN KEY(workspace_id,request) REFERENCES quote_requests(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,customer) REFERENCES sales_customers(workspace_id,id) ON DELETE CASCADE
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['review_setup','review_asks'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON review_setup TO gp_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON review_asks TO gp_runtime;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead','ask'));
