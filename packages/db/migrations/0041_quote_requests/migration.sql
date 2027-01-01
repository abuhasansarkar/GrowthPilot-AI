-- The form that visitors of a business fill in, and what they sent. Only the owner reads it.
CREATE TABLE quote_forms(
 workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
 key text NOT NULL UNIQUE CHECK(key ~ '^[A-Za-z0-9_-]{22}$'),
 active boolean NOT NULL DEFAULT false,
 setup jsonb NOT NULL CHECK(jsonb_typeof(setup)='object'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- A telephone number belongs to the profile like the email address does.
ALTER TABLE sales_customers ADD COLUMN phone text CHECK(length(phone) BETWEEN 7 AND 40);
CREATE TABLE quote_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 state text NOT NULL CHECK(state IN ('new','answered','won','lost','spam')),
 name text NOT NULL, email text, phone text,
 service text NOT NULL, area text NOT NULL DEFAULT '', message text NOT NULL DEFAULT '',
 heard text, link_id uuid, digest text NOT NULL,
 -- Typed in by the owner after a call or a visit.
 manual boolean NOT NULL DEFAULT false,
 -- What the job is worth in USD cents, entered by the owner.
 value bigint CHECK(value BETWEEN 1 AND 999999999999),
 customer uuid, reminded integer NOT NULL DEFAULT 0 CHECK(reminded BETWEEN 0 AND 3),
 received_at timestamptz NOT NULL DEFAULT now(),
 answered_at timestamptz, closed_at timestamptz,
 erased boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(workspace_id,id),
 CHECK(erased OR manual OR email IS NOT NULL OR phone IS NOT NULL),
 CHECK(state<>'won' OR closed_at IS NOT NULL),
 FOREIGN KEY(workspace_id,link_id) REFERENCES tracking_links(workspace_id,id),
 FOREIGN KEY(workspace_id,customer) REFERENCES sales_customers(workspace_id,id)
);
CREATE INDEX quote_requests_recent ON quote_requests(workspace_id,state,received_at DESC,id DESC);
CREATE INDEX quote_requests_month ON quote_requests(workspace_id,received_at);
CREATE INDEX quote_requests_customer ON quote_requests(workspace_id,customer);
CREATE INDEX quote_requests_digest ON quote_requests(workspace_id,digest,received_at);
CREATE TABLE quote_photos(
 request uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 image bytea NOT NULL CHECK(length(image)<=1000000),
 UNIQUE(workspace_id,request),
 FOREIGN KEY(workspace_id,request) REFERENCES quote_requests(workspace_id,id) ON DELETE CASCADE
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['quote_forms','quote_requests','quote_photos'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_scope ON %I TO gp_runtime USING(workspace_id=current_workspace() AND EXISTS(SELECT FROM memberships m WHERE m.workspace_id=current_workspace() AND m.user_id=current_setting(''app.actor'',true) AND m.role=''owner''))',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON quote_forms,quote_requests TO gp_runtime;
GRANT SELECT,INSERT,DELETE ON quote_photos TO gp_runtime;

-- A public address names no workspace, so this finds it. It tells nothing else.
CREATE FUNCTION quote_form_owner(address text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT workspace_id FROM quote_forms WHERE key=address AND active
$$;
-- Names and contact details go when nobody needs them any more. The counts stay.
CREATE FUNCTION clean_quote_requests() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE junk integer; old integer;
BEGIN
 DELETE FROM quote_requests WHERE state='spam' AND received_at<now()-interval '30 days';
 GET DIAGNOSTICS junk=ROW_COUNT;
 DELETE FROM quote_photos p USING quote_requests r
  WHERE r.id=p.request AND r.customer IS NULL AND r.received_at<now()-interval '12 months';
 UPDATE quote_requests SET name='Removed',email=NULL,phone=NULL,area='',message='',erased=true,revision=revision+1
  WHERE customer IS NULL AND NOT erased AND received_at<now()-interval '12 months';
 GET DIAGNOSTICS old=ROW_COUNT;
 RETURN junk+old;
END $$;
-- Erasing a customer also erases the requests this person sent.
CREATE FUNCTION erase_customer_requests() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 DELETE FROM quote_photos p USING quote_requests r
  WHERE r.id=p.request AND r.workspace_id=NEW.workspace_id AND r.customer=NEW.id;
 UPDATE quote_requests SET name='Removed',email=NULL,phone=NULL,area='',message='',erased=true,revision=revision+1
  WHERE workspace_id=NEW.workspace_id AND customer=NEW.id AND NOT erased;
 RETURN NULL;
END $$;
CREATE TRIGGER erase_customer_requests AFTER UPDATE OF erased ON sales_customers
 FOR EACH ROW WHEN (NEW.erased AND NOT OLD.erased) EXECUTE FUNCTION erase_customer_requests();
REVOKE ALL ON FUNCTION quote_form_owner(text),clean_quote_requests(),erase_customer_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION quote_form_owner(text),clean_quote_requests() TO gp_runtime;
ALTER TABLE automation_queue DROP CONSTRAINT automation_queue_kind_check;
ALTER TABLE automation_queue ADD CONSTRAINT automation_queue_kind_check CHECK(kind IN ('notify','push','rule','batch','insights','followup','crm','report','journey','briefing','lead'));
