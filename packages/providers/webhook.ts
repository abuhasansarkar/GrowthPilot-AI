import { request } from "node:https";
import { resolve4 } from "node:dns/promises";
import { publicAddress, validateUrl } from "./website";
// Sends one POST to a server that a customer chose. The name is looked up once
// and the connection goes to exactly that checked address, so a name cannot
// point to this network in between. Redirects are never followed.
export async function postPublic(
  target: string,
  headers: Record<string, string>,
  body: string,
  lookup: (host: string) => Promise<string[]> = resolve4,
  limit = 8000,
): Promise<number> {
  const url = validateUrl(target),
    signal = AbortSignal.timeout(limit);
  const ip = publicAddress(
    await Promise.race([
      lookup(url.hostname),
      new Promise<never>((_, reject) =>
        signal.addEventListener("abort", () => reject(Error("DNS timeout")), {
          once: true,
        }),
      ),
    ]),
  );
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: ip,
        servername: url.hostname,
        path: url.pathname,
        port: 443,
        method: "POST",
        agent: false,
        signal,
        headers: {
          ...headers,
          Host: url.hostname,
          "User-Agent": "GrowthPilotBot/1.0",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        // Only the status counts. The answer itself is never read.
        resolve(res.statusCode ?? 0);
        res.destroy();
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}
