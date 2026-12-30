-- Expand only. The previous release ignores the new table and policy.
CREATE TABLE ideas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces,
 author text NOT NULL REFERENCES "user"(id),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
 note text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
 tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 8),
 stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new','planned','done')),
 source text CHECK (length(source) <= 1024),
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ideas_recent ON ideas(workspace_id,updated_at DESC,id);
ALTER TABLE ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE ideas FORCE ROW LEVEL SECURITY;
CREATE POLICY idea_scope ON ideas TO gp_runtime USING (
 workspace_id=current_workspace() AND EXISTS (SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
  AND m.user_id=current_setting('app.actor',true) AND m.role IN ('owner','editor')));
GRANT SELECT,INSERT,DELETE ON ideas TO gp_runtime;
GRANT UPDATE(title,note,tags,stage,revision,updated_at) ON ideas TO gp_runtime;
-- The owner can correct the business profile. Other columns stay fixed.
CREATE POLICY edit_profile ON workspaces FOR UPDATE TO gp_runtime USING (
 workspace_id=current_workspace() AND EXISTS (SELECT FROM memberships m WHERE m.workspace_id=current_workspace()
  AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT UPDATE(name,timezone,locale,city,service,cta,revision,updated_at) ON workspaces TO gp_runtime;
CREATE INDEX access_recent ON access_events(workspace_id,created_at DESC,id DESC);
-- Only the owner reads the activity log. Every member still adds to it.
CREATE POLICY owner_reads_events ON access_events AS RESTRICTIVE FOR SELECT TO gp_runtime USING (
 EXISTS (SELECT FROM memberships m WHERE m.workspace_id=access_events.workspace_id
  AND m.user_id=current_setting('app.actor',true) AND m.role='owner'));
GRANT SELECT ON access_events TO gp_runtime;
