ALTER TABLE sites ADD COLUMN seo jsonb, ADD COLUMN seo_version integer NOT NULL DEFAULT 1;
ALTER TABLE crawl_runs ADD COLUMN repair boolean NOT NULL DEFAULT false;
