-- How many seconds the oldest task of the worker is late. The monitor sees a
-- number only, never whose task it is.
CREATE FUNCTION automation_lag() RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(max(extract(epoch FROM now()-next_at)),0)::int FROM automation_queue WHERE next_at<now()
$$;
REVOKE ALL ON FUNCTION automation_lag() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION automation_lag() TO gp_runtime;
