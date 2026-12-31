-- Losing a seat must stop its tasks even if no future sale wakes the worker.
-- The editor can leave without being able to read the owner-only tables.
CREATE FUNCTION stop_departed_journeys() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.role NOT IN ('owner','editor') THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.role=NEW.role OR (OLD.role='editor' AND NEW.role='owner') THEN RETURN NULL; END IF;
 END IF;
 UPDATE public.journeys SET active=false,revision=revision+1
 WHERE workspace_id=OLD.workspace_id AND active
 AND (actor=OLD.user_id OR design->>'assignee'=OLD.id::text);
 UPDATE public.journey_runs r SET state='cancelled',note='Owner or assignee changed',revision=r.revision+1
 FROM public.journeys f WHERE r.workspace_id=OLD.workspace_id AND f.workspace_id=r.workspace_id AND f.id=r.flow
 AND r.state IN ('waiting','review','assigned') AND (f.actor=OLD.user_id OR r.assignee=OLD.id);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION stop_departed_journeys() FROM PUBLIC;
CREATE TRIGGER stop_departed_journeys AFTER DELETE OR UPDATE OF role ON memberships
 FOR EACH ROW EXECUTE FUNCTION stop_departed_journeys();

-- Suppression is immediate, including for paused workflows with no scheduled job.
CREATE FUNCTION stop_suppressed_journeys() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='sales_customers' THEN
  UPDATE public.journey_runs SET state='cancelled',note='No longer eligible',revision=revision+1
  WHERE workspace_id=NEW.workspace_id AND customer=NEW.id AND state IN ('waiting','review','assigned');
 ELSE
  UPDATE public.journey_runs r SET state='cancelled',note='No longer eligible',revision=r.revision+1
  FROM public.sales_customers c WHERE r.workspace_id=NEW.workspace_id AND c.workspace_id=r.workspace_id
  AND r.customer=c.id AND c.email=NEW.email AND r.state IN ('waiting','review','assigned');
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION stop_suppressed_journeys() FROM PUBLIC;
CREATE TRIGGER stop_blocked_journeys AFTER UPDATE OF blocked,erased ON sales_customers
 FOR EACH ROW WHEN (NEW.blocked OR NEW.erased) EXECUTE FUNCTION stop_suppressed_journeys();
CREATE TRIGGER stop_withdrawn_journeys AFTER UPDATE OF withdrawn_at ON followup_contacts
 FOR EACH ROW WHEN (NEW.withdrawn_at IS NOT NULL) EXECUTE FUNCTION stop_suppressed_journeys();
