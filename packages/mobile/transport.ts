import type { z } from "zod";
import { canReplay } from "../contracts/replay";
import { tolerant } from "./tolerant";
// Talks to the API from a phone. It sends a token and never a cookie.
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type Config = {
  origin: string;
  fetch?: Fetcher;
  // Allows http on this computer while the app is developed.
  local?: boolean;
  timeoutMs?: number;
  token?: () => Promise<string | null> | string | null;
  // The server no longer accepts the token.
  signedOut?: () => Promise<void> | void;
  retries?: number;
  pause?: (ms: number) => Promise<void>;
};
type Query = Record<string, string | number | undefined>;
type Write = {
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  // Names one tap. Keep it when the person taps "Try again".
  key?: string;
  ifMatch?: number;
  // A sign-in is never repeated on its own.
  once?: boolean;
} & ({ body?: unknown; form?: never } | { body?: never; form: FormData });
type Options = (
  | { method?: "GET"; body?: never; form?: never; key?: never; once?: never }
  | Write
) & { query?: Query; signal?: AbortSignal };
type Failure =
  "network" | "timeout" | "cancelled" | "http" | "invalid-response";
type Refusal = {
  code?: string;
  // Text of the server that may be shown to the person.
  reason?: string;
  fields?: string[];
  retryable?: boolean;
  retryAfterSeconds?: number;
  trace?: string;
};
export class ApiFailure extends Error {
  readonly code?: string;
  readonly reason?: string;
  readonly fields: string[];
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly trace?: string;
  constructor(
    readonly kind: Failure,
    readonly status = 0,
    info: Refusal = {},
  ) {
    super(status ? "Request failed (" + status + ")" : kind);
    this.name = "ApiFailure";
    this.code = info.code;
    this.reason = info.reason;
    this.fields = info.fields ?? [];
    this.retryable =
      info.retryable ?? (kind === "network" || kind === "timeout");
    this.retryAfterSeconds = info.retryAfterSeconds;
    this.trace = info.trace;
  }
}
function refusal(info: unknown, retryAfter: string | null): Refusal {
  const x = (info && typeof info === "object" ? info : {}) as Record<
    string,
    unknown
  >;
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  return {
    code: text(x.code),
    reason: text(x.message),
    fields: Array.isArray(x.fields)
      ? x.fields.filter((f) => typeof f === "string")
      : [],
    retryable: x.retryable === true,
    trace: text(x.trace),
    retryAfterSeconds:
      retryAfter && /^\d{1,8}$/.test(retryAfter)
        ? Number(retryAfter)
        : undefined,
  };
}
const safeOrigin = (config: Config) => {
  const base = new URL(config.origin);
  // 10.0.2.2 is this computer as an Android emulator sees it.
  const loopback =
    config.local &&
    base.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]", "10.0.2.2"].includes(base.hostname);
  if (
    (base.protocol !== "https:" && !loopback) ||
    base.origin !== config.origin.replace(/\/$/, "")
  )
    throw new Error(
      "Use an HTTPS origin, or explicitly enable local loopback.",
    );
  return base.origin;
};
// Not a secret. It only has to differ from every other tap of this person.
export const newKey = () =>
  [Date.now(), ...Array.from({ length: 3 }, () => Math.random() * 2 ** 32)]
    .map((n) => Math.floor(n).toString(36))
    .join("-")
    .padEnd(16, "0");
export function createTransport(config: Config) {
  const origin = safeOrigin(config);
  const send = config.fetch ?? fetch;
  const timeout = config.timeoutMs ?? 20000,
    retries = config.retries ?? 2;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 300000)
    throw new Error("Invalid timeout");
  if (!Number.isSafeInteger(retries) || retries < 0 || retries > 5)
    throw new Error("Invalid retry count");
  const pause =
    config.pause ??
    ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  function address(parts: readonly string[], given?: Query) {
    if (
      (parts[0] !== "v1" && !(parts[0] === "api" && parts[1] === "auth")) ||
      parts.some((p) => !p || p === "." || p === ".." || /[\\/]/.test(p))
    )
      throw new Error("Invalid API path");
    const query = Object.entries(given ?? {})
      .filter(([, v]) => v !== undefined)
      .map(
        ([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(String(v)),
      )
      .join("&");
    return (
      origin +
      "/" +
      parts.map(encodeURIComponent).join("/") +
      (query ? "?" + query : "")
    );
  }
  async function signed(): Promise<Record<string, string>> {
    const token = await config.token?.();
    return token ? { Authorization: "Bearer " + token } : {};
  }
  async function attempt<T>(
    url: string,
    opts: Options,
    original: Record<string, string>,
    key: string | undefined,
    read: (res: Response) => Promise<T>,
  ) {
    const headers = { ...original };
    if (key) headers["Idempotency-Key"] = key;
    if ("ifMatch" in opts && opts.ifMatch !== undefined) {
      if (!Number.isSafeInteger(opts.ifMatch) || opts.ifMatch < 1)
        throw new Error("Invalid revision");
      headers["If-Match"] = '"' + opts.ifMatch + '"';
    }
    let body: RequestInit["body"] = opts.form;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    if (opts.signal?.aborted) throw new ApiFailure("cancelled");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    opts.signal?.addEventListener("abort", cancel);
    const timer = setTimeout(cancel, timeout);
    try {
      const res = await send(url, {
        method: opts.method ?? "GET",
        headers,
        body,
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
      });
      if (!res.ok) {
        const info: unknown = await res.json().catch(() => null);
        if (
          res.status === 401 &&
          headers.Authorization &&
          (await signed()).Authorization === headers.Authorization
        )
          await config.signedOut?.();
        throw new ApiFailure(
          "http",
          res.status,
          refusal(info, res.headers.get("retry-after")),
        );
      }
      return await read(res);
    } catch (error) {
      if (controller.signal.aborted)
        throw new ApiFailure(opts.signal?.aborted ? "cancelled" : "timeout");
      if (error instanceof ApiFailure) throw error;
      throw new ApiFailure("network");
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", cancel);
    }
  }
  async function request<T>(
    parts: readonly string[],
    opts: Options,
    read: (res: Response) => Promise<T>,
  ) {
    const url = address(parts, opts.query),
      method = opts.method ?? "GET",
      write = method !== "GET",
      // The same key for every attempt, so the server does the work only once.
      key =
        write && !opts.once && canReplay("/" + parts.join("/"), method)
          ? (opts.key ?? newKey())
          : undefined;
    const original = await signed();
    for (let n = 0; ; n++)
      try {
        if (n && (await signed()).Authorization !== original.Authorization)
          throw new ApiFailure("cancelled");
        return await attempt(url, opts, original, key, read);
      } catch (error) {
        // A limit asks a person to wait. Repeating it at once makes it worse.
        if (
          !(error instanceof ApiFailure) ||
          !error.retryable ||
          error.status === 429 ||
          (write && !key) ||
          n >= retries
        )
          throw error;
        await pause(500 * 2 ** n);
      }
  }
  return {
    origin,
    signed,
    json<T>(path: readonly string[], schema: z.ZodType<T>, opts: Options = {}) {
      return request(path, opts, async (res) => {
        try {
          return tolerant(schema).parse(await res.json());
        } catch {
          throw new ApiFailure("invalid-response", res.status);
        }
      });
    },
    download(
      path: readonly string[],
      mime:
        | "image/png"
        | "image/jpeg"
        | "text/csv"
        | "text/plain"
        | "application/json",
      opts: Options = {},
    ) {
      return request(path, opts, async (res) => {
        if (
          res.headers
            .get("content-type")
            ?.split(";")[0]
            ?.trim()
            .toLowerCase() !== mime
        )
          throw new ApiFailure("invalid-response", res.status);
        return res.arrayBuffer();
      });
    },
  };
}
export type Transport = ReturnType<typeof createTransport>;
