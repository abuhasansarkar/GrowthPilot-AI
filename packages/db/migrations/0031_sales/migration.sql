CREATE TABLE sales_customers (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 segment text NOT NULL CHECK(segment IN ('B2B','B2C')), name text NOT NULL, decision text NOT NULL,
 email text, due text, blocked boolean NOT NULL DEFAULT false, erased boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(workspace_id,id), UNIQUE(workspace_id,segment,email)
);
CREATE TABLE sales_deals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, customer uuid NOT NULL,
 ref text NOT NULL, title text NOT NULL, value bigint NOT NULL CHECK(value BETWEEN 1 AND 999999999999),
 campaign uuid, history jsonb NOT NULL CHECK(jsonb_typeof(history)='array' AND jsonb_array_length(history)>0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(workspace_id,ref),
 FOREIGN KEY(workspace_id,customer) REFERENCES sales_customers(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX sales_deals_workspace_id_customer_idx ON sales_deals(workspace_id,customer);
CREATE TABLE sales_entries (
 workspace_id uuid NOT NULL, ref text NOT NULL, sale text NOT NULL, day text NOT NULL,
 currency text NOT NULL CHECK(currency='USD'), kind text NOT NULL CHECK(kind IN ('payment','refund')),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 999999999999),
 PRIMARY KEY(workspace_id,ref),
 FOREIGN KEY(workspace_id,sale) REFERENCES sales_deals(workspace_id,ref) ON DELETE CASCADE
);
CREATE INDEX sales_entries_workspace_id_sale_idx ON sales_entries(workspace_id,sale);
GRANT SELECT,INSERT,UPDATE ON sales_customers,sales_deals TO gp_runtime;
GRANT SELECT,INSERT ON sales_entries TO gp_runtime;
ALTER TABLE sales_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_customers FORCE ROW LEVEL SECURITY;
CREATE POLICY sales_owner ON sales_customers TO gp_runtime
 USING(workspace_id=current_workspace() AND EXISTS(
  SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
   AND m.user_id=current_setting('app.actor',true) AND m.role='owner'
 ));
ALTER TABLE sales_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_deals FORCE ROW LEVEL SECURITY;
CREATE POLICY sales_owner ON sales_deals TO gp_runtime
 USING(workspace_id=current_workspace() AND EXISTS(
  SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
   AND m.user_id=current_setting('app.actor',true) AND m.role='owner'
 ));
ALTER TABLE sales_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY sales_owner ON sales_entries TO gp_runtime
 USING(workspace_id=current_workspace() AND EXISTS(
  SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
   AND m.user_id=current_setting('app.actor',true) AND m.role='owner'
 ));
