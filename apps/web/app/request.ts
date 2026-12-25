export async function request<T = unknown>(
  path: string,
  data?: unknown,
  revision?: number,
): Promise<T> {
  const response = await fetch(path, {
    method: revision ? "PATCH" : data ? "POST" : "GET",
    cache: "no-store",
    ...(data
      ? {
          headers: {
            "Content-Type": "application/json",
            ...(revision ? { "If-Match": '"' + revision + '"' } : {}),
          },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      response.status === 401 &&
      path.startsWith("/v1/") &&
      result?.message !== "Reauthentication failed"
    )
      location.replace("/account");
    throw Error(
      result?.message === "Forbidden"
        ? "You do not have access to this. Ask the workspace owner."
        : result?.message || "Unable to complete this request. Try again.",
    );
  }
  return result;
}
export function rememberInvite() {
  if (/^#invite=[0-9a-f-]{36}\.[a-f0-9]{64}$/.test(location.hash)) {
    sessionStorage.setItem("invitation", location.hash.slice(8));
    history.replaceState(null, "", location.pathname);
  }
}
