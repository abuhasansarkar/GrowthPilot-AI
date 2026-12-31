import { randomUUID } from "node:crypto";
// Messages from a database or provider can quote customer data, so only the
// type, the code and the place in our own code are written to the log.
export function report(error: unknown, where: string, trace = randomUUID()) {
  const e = (error ?? {}) as { name?: string; code?: unknown; stack?: string };
  console.error(
    JSON.stringify({
      event: "error",
      at: new Date().toISOString(),
      trace,
      where,
      name: e.name ?? "Unknown",
      ...(typeof e.code === "string" ? { code: e.code } : {}),
      stack: (e.stack ?? "")
        .split("\n")
        .filter((line) => /^\s+at /.test(line))
        .slice(0, 6)
        .map((line) => line.trim()),
    }),
  );
  return trace;
}
// The payment service refused or did not answer. The message is for the customer.
export class BillingError extends Error {
  constructor(
    message: string,
    public status = 0,
    public code = "",
  ) {
    super(message);
  }
}
