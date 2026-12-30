CREATE TABLE report_brands (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80), accent text NOT NULL CHECK(accent ~ '^#[0-9a-f]{6}$'),
 contact text NOT NULL DEFAULT '' CHECK(length(contact)<=160), logo bytea CHECK(octet_length(logo)<=400000),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE TABLE client_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'), logo bytea,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','withdrawn')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,id)
);
-- Only a digest of the link secret is stored. A leaked backup cannot open a report.
CREATE TABLE report_shares (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, report uuid NOT NULL,
 digest text NOT NULL CHECK(length(digest)=64), expires_at timestamptz NOT NULL, revoked_at timestamptz,
 views integer NOT NULL DEFAULT 0, last_view timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at<=created_at+interval '31 days'),
 FOREIGN KEY(workspace_id,report) REFERENCES client_reports(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX report_shares_report ON report_shares(workspace_id,report);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['report_brands','client_reports','report_shares'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO gp_runtime',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
-- Members of this workspace may read a report after the owner publishes it.
CREATE POLICY members_read_published ON client_reports FOR SELECT TO gp_runtime USING(workspace_id=current_workspace()
 AND state='published' AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true)));
