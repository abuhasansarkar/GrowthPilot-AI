// Used by the API, OpenAPI and the phone client. Public receivers validate
// their own secrets, and a browser handoff uses the website session.
export function usesSession(path: string, method: string) {
  if (
    !path.startsWith("/v1/") ||
    path.endsWith("/callback") ||
    path.endsWith("/webhook") ||
    path === "/v1/billing/stripe"
  )
    return false;
  if (
    method === "POST" &&
    (path === "/v1/sessions" || path.startsWith("/v1/sessions/"))
  )
    return false;
  return !/^\/v1\/(app|demo|destinations|media|events|forms|quote|email-choice|stop-emails|crm-receiver|shared-reports)(\/|$)/.test(
    path,
  );
}
export function canReplay(path: string, method: string) {
  return (
    method !== "GET" &&
    usesSession(path, method) &&
    !path.startsWith("/v1/sessions") &&
    !path.endsWith("/studio/render")
  );
}
