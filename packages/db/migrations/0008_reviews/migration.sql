CREATE TABLE reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,campaign_id uuid NOT NULL,
 revision int NOT NULL, slot int NOT NULL CHECK(slot>=0), reviewer uuid NOT NULL,
 hash text NOT NULL, snapshot jsonb NOT NULL, history jsonb NOT NULL,
 state text NOT NULL DEFAULT 'in_review', version int NOT NULL DEFAULT 1,
 delivery jsonb, updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,campaign_id,revision,slot),
 FOREIGN KEY(workspace_id,campaign_id,revision) REFERENCES studio_versions(workspace_id,campaign_id,revision)
);
CREATE INDEX review_queue ON reviews(workspace_id,state,updated_at);
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY review_scope ON reviews TO gp_runtime USING (
 workspace_id=current_workspace() AND EXISTS(SELECT 1 FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting('app.actor',true) AND (m.role IN ('owner','editor') OR (m.role='reviewer' AND m.id=reviews.reviewer))));
GRANT SELECT,INSERT ON reviews TO gp_runtime;
GRANT UPDATE(state,history,version,delivery,updated_at) ON reviews TO gp_runtime;
