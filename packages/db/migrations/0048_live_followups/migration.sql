-- Follow-ups may hold real addresses once the owner of the server allows it.
-- The API and the worker still accept only @example.test in demo mode.
ALTER TABLE followup_contacts DROP CONSTRAINT followup_contacts_email_check;
ALTER TABLE followup_contacts ADD CONSTRAINT followup_contacts_email_check
 CHECK(email=lower(email) AND length(email)<=254 AND email LIKE '_%@_%._%' AND email!~'\s');
-- Who the customer answers and which business the emails come from.
ALTER TABLE followup_flows ADD COLUMN reply_to text, ADD COLUMN address text;
-- The receiver of one workspace. Its signing key is sealed with TOKEN_KEY.
ALTER TABLE crm_links ADD COLUMN url text, ADD COLUMN signing_key text, ADD COLUMN connected_at timestamptz,
 ADD CONSTRAINT crm_links_receiver_check CHECK(url IS NULL OR (url LIKE 'https://%' AND signing_key IS NOT NULL AND connected_at IS NOT NULL));
-- Without a yes an address may stay for a day. The worker calls this every hour,
-- also while the emails are switched off. Somebody who left stays on the list, so
-- nobody writes to them again. The fictional addresses of the demo stay too.
CREATE FUNCTION forget_signups() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH gone AS (
  UPDATE followup_contacts SET email='removed-'||id||'@removed.invalid',
   status=CASE status WHEN 'stopped' THEN status ELSE 'expired' END, revision=revision+1,
   history=jsonb_build_array(jsonb_build_object('at',to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'event','Never confirmed. Address removed.'))
  WHERE confirmed_at IS NULL AND withdrawn_at IS NULL AND requested_at<now()-interval '1 day'
   AND email NOT LIKE '%@removed.invalid' AND email NOT LIKE '%@example.test'
  RETURNING workspace_id,id
 ), done AS (
  DELETE FROM automation_queue q USING gone WHERE q.workspace_id=gone.workspace_id AND q.kind='followup' AND q.subject=gone.id::text
 ) SELECT count(*)::int FROM gone
$$;
REVOKE ALL ON FUNCTION forget_signups() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION forget_signups() TO gp_runtime;
