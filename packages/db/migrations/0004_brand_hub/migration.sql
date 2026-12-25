CREATE TABLE sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  url text NOT NULL,
  locale text NOT NULL,
  challenge text NOT NULL,
  verified_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  UNIQUE(workspace_id,id), UNIQUE(workspace_id,url)
);
CREATE TABLE crawl_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  site_id uuid,
  actor text NOT NULL REFERENCES "user"(id),
  source text NOT NULL,
  consent_at timestamptz,
  status text NOT NULL CHECK(status IN ('queued','running','completed','partial','failed')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,site_id) REFERENCES sites(workspace_id,id),
  CHECK(site_id IS NULL OR consent_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_scan_per_brand ON crawl_runs(workspace_id) WHERE status IN ('queued','running');
CREATE INDEX runs_latest ON crawl_runs(workspace_id,created_at DESC);
CREATE TABLE pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  run_id uuid NOT NULL,
  url text NOT NULL,
  depth integer NOT NULL,
  reason text,
  checksum text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,id),
  FOREIGN KEY(workspace_id,run_id) REFERENCES crawl_runs(workspace_id,id)
);
CREATE INDEX pages_run ON pages(workspace_id,run_id);
CREATE TABLE brand_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  page_id uuid NOT NULL,
  field text NOT NULL,
  value text NOT NULL,
  original text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
  locked boolean NOT NULL DEFAULT false,
  edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  UNIQUE(workspace_id,id), UNIQUE(workspace_id,field,original),
  FOREIGN KEY(workspace_id,page_id) REFERENCES pages(workspace_id,id),
  CHECK(NOT locked OR state='approved')
);
CREATE TABLE brand_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces,
  fact_id uuid NOT NULL,
  revision integer NOT NULL,
  actor text NOT NULL REFERENCES "user"(id),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,fact_id,revision),
  FOREIGN KEY(workspace_id,fact_id) REFERENCES brand_facts(workspace_id,id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sites','crawl_runs','pages','brand_facts','brand_versions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY brand_scope ON %I TO gp_runtime USING (
       workspace_id=current_workspace() AND EXISTS (
         SELECT 1 FROM memberships m WHERE m.workspace_id=current_workspace()
         AND m.user_id=current_setting(''app.actor'',true)
       ))',t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO gp_runtime',t);
  END LOOP;
END $$;
GRANT UPDATE ON sites,crawl_runs,brand_facts TO gp_runtime;
