CREATE TABLE linkedin_demo_accounts (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces,
 actor text NOT NULL, handle text NOT NULL CHECK (handle IN ('alex_demo','harbor_company')),
 connected boolean NOT NULL, revision integer NOT NULL DEFAULT 1
);
CREATE TABLE linkedin_demo_posts (
 workspace_id uuid NOT NULL REFERENCES workspaces,
 review_id uuid NOT NULL,
 handle text NOT NULL, media_id uuid NOT NULL DEFAULT gen_random_uuid(),
 caption text NOT NULL, alt text NOT NULL, jpeg bytea NOT NULL CHECK (octet_length(jpeg)<=8000000),
 approved_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,review_id), UNIQUE(media_id),
 FOREIGN KEY(workspace_id,review_id) REFERENCES reviews(workspace_id,id)
);
CREATE INDEX linkedin_window ON linkedin_demo_posts(workspace_id,handle,created_at);
DO $$
DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['linkedin_demo_accounts','linkedin_demo_posts'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY linkedin_owner ON %I TO gp_runtime USING (workspace_id=current_workspace() AND EXISTS (SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 EXECUTE format('GRANT SELECT,INSERT ON %I TO gp_runtime',t);
END LOOP;
END $$;
GRANT UPDATE ON linkedin_demo_accounts TO gp_runtime;