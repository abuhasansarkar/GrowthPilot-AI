-- Emails to past customers. Only people who agreed get one, and only until they press stop.
CREATE TABLE news_setup(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 name text NOT NULL, reply text NOT NULL,
 -- The postal address that US law asks for in every such email.
 address text NOT NULL,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
-- A purchase is no consent. This row says who agreed, when and how.
CREATE TABLE news_consents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 customer uuid NOT NULL,
 -- Of the address that agreed. A changed address has to agree again.
 digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 how text NOT NULL CHECK(how IN ('form','person','phone','email','paper')),
 agreed_at timestamptz NOT NULL,
 withdrawn_at timestamptz,
 -- In the stop link. It works for as long as the email exists.
 stop_token text NOT NULL DEFAULT replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') CHECK(stop_token ~ '^[0-9a-f]{64}$'),
 UNIQUE(workspace_id,customer),
 FOREIGN KEY(workspace_id,customer) REFERENCES sales_customers(workspace_id,id) ON DELETE CASCADE
);
-- Outlives the customer, so the same address is never written to again by mistake.
CREATE TABLE news_stops(
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 stopped_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,digest)
);
CREATE TABLE news_letters(
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 actor text NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','sending','paused','sent','cancelled')),
 content jsonb NOT NULL, issue text,
 created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(workspace_id,id),
 CHECK((state='draft')=(started_at IS NULL))
);
CREATE INDEX news_letters_recent ON news_letters(workspace_id,created_at DESC);
CREATE TABLE news_sends(
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 letter uuid NOT NULL, customer uuid NOT NULL,
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','sent','failed','skipped')),
 attempts integer NOT NULL DEFAULT 0, sent_at timestamptz,
 PRIMARY KEY(letter,customer),
 CHECK(state<>'sent' OR sent_at IS NOT NULL),
 FOREIGN KEY(workspace_id,letter) REFERENCES news_letters(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,customer) REFERENCES sales_customers(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX news_sends_customer ON news_sends(workspace_id,customer,sent_at DESC);
-- All customer emails leave through one mail account. This tells how many did in
-- the last hour, and nothing about who sent them.
CREATE INDEX news_sends_recent ON news_sends(sent_at) WHERE state='sent';
CREATE FUNCTION news_sent_lately() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT count(*)::integer FROM news_sends WHERE state='sent' AND sent_at>now()-interval '1 hour'
$$;
REVOKE ALL ON FUNCTION news_sent_lately() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION news_sent_lately() TO gp_runtime;
-- Somebody who asks for a quote can agree in the same form.
ALTER TABLE quote_requests ADD COLUMN news boolean NOT NULL DEFAULT false;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['news_setup','news_consents','news_stops','news_letters','news_sends'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON news_setup,news_consents TO gp_runtime;
-- Nobody takes back a stop here.
GRANT SELECT,INSERT ON news_stops TO gp_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON news_letters,news_sends TO gp_runtime;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead','ask','waiting','client_report','google','news'));
