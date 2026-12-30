export async function request<T = unknown>(
  path: string,
  data?: unknown,
  revision?: number,
  signal?: AbortSignal,
  method = revision ? "PATCH" : data ? "POST" : "GET",
): Promise<T> {
  if (
    typeof navigator !== "undefined" &&
    navigator.onLine === false &&
    method !== "GET"
  )
    throw Error("Offline. Reconnect before submitting your changes.");
  const response = await fetch(path, {
    method,
    cache: "no-store",
    signal,
    ...(data
      ? {
          headers: {
            "Content-Type": "application/json",
            ...(revision ? { "If-Match": '"' + revision + '"' } : {}),
          },
          body: JSON.stringify(data),
        }
      : {}),
  }).catch((error: unknown) => {
    if (signal?.aborted || !(error instanceof TypeError)) throw error;
    throw Error(
      method === "GET"
        ? "Unable to connect. Check your connection and try again."
        : "Connection interrupted. Check whether the change was saved before trying again.",
    );
  });
  // Nest also returns empty responses for commands without a result.
  const body = await response.text();
  let result;
  try {
    result = body ? JSON.parse(body) : null;
  } catch {
    if (response.ok)
      throw Error("Unexpected server response. Please try again.");
  }
  if (
    response.ok &&
    path.startsWith("/api/auth/") &&
    data &&
    response.status !== 204 &&
    !result
  ) {
    throw Error("Unexpected authentication response. Please try again.");
  }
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
