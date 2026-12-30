"use client";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { request } from "../request";
import { useGuard, useShell } from "./shell";
import { Loading, PageHead } from "./ui";
// One record set that a page reads, changes and shows errors for.
export function useResource<T>(path: string) {
  const [data, set] = useState<T>(),
    [error, fail] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false),
    [dirty, mark] = useState(false),
    // A new number clears every form after a successful save.
    [version, next] = useState(0);
  useGuard(dirty, "Discard your unsaved changes?");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const result = await request<T>(path, undefined, undefined, signal);
        if (signal?.aborted) return;
        set(result);
        fail("");
      } catch (e) {
        if (!signal?.aborted) fail((e as Error).message);
      }
    },
    [path],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  async function run<R>(work: () => Promise<R>, done: string) {
    if (busy) return;
    wait(true);
    fail("");
    inform("");
    try {
      const result = await work();
      mark(false);
      next((n) => n + 1);
      inform(done);
      return result;
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const send = async (body: object, done: string, to = path) => {
    const result = await run(() => request<T>(to, body), done);
    if (result) set(result);
    return result;
  };
  // Leaving a view drops its unsaved form and its last message.
  const clear = () => {
    mark(false);
    inform("");
    fail("");
  };
  return {
    data,
    set,
    clear,
    error,
    info,
    busy,
    dirty,
    mark,
    version,
    load,
    run,
    send,
    fail,
  };
}
export type Resource<T> = ReturnType<typeof useResource<T>>;
export const text = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();
export function onSubmit(save: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    save(new FormData(e.currentTarget));
  };
}
export function Messages({
  error,
  info,
  retry,
}: {
  error: string;
  info: string;
  retry: () => void;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="banner bad">
          {error}{" "}
          <button type="button" className="link" onClick={retry}>
            Reload
          </button>
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
    </>
  );
}
// Waits for the workspace, so a page never mixes two clients.
export function InWorkspace({
  wid,
  title,
  children,
}: {
  wid: string;
  title: string;
  children: ReactNode;
}) {
  const { current, busy, error } = useShell();
  if (current?.id === wid) return children;
  return (
    <main className="page">
      <PageHead title={title} />
      {busy ? (
        <Loading />
      ) : (
        <p role="alert">{error || "Workspace unavailable"}</p>
      )}
    </main>
  );
}
