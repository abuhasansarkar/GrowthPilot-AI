import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
// A small copy of the storage on this computer. It keeps files in memory and
// answers like the S3 interface of Cloudflare R2.
export async function bucket(page = 1000) {
  const files = new Map<string, Buffer>();
  const seen: string[] = [];
  let failures: { status: number; code: string }[] = [];
  const server = createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    const body = Buffer.concat(parts);
    const url = new URL(req.url!, "http://127.0.0.1"),
      name = decodeURIComponent(url.pathname.slice("/pictures/".length));
    seen.push(req.method + " " + url.pathname);
    const answer = (status: number, data: string | Buffer = "") =>
      res.writeHead(status).end(data);
    const refuse = (status: number, code: string) =>
      answer(status, `<Error><Code>${code}</Code></Error>`);
    const failure = failures.shift();
    if (failure) return refuse(failure.status, failure.code);
    const { authorization = "" } = req.headers;
    if (!authorization.startsWith("AWS4-HMAC-SHA256 Credential=" + login.id))
      return refuse(401, "Unauthorized");
    if (
      req.headers["x-amz-content-sha256"] !==
      createHash("sha256").update(body).digest("hex")
    )
      return refuse(400, "XAmzContentSHA256Mismatch");
    if (!url.pathname.startsWith("/pictures/"))
      return refuse(404, "NoSuchBucket");
    if (req.method === "PUT") {
      files.set(name, body);
      return answer(200);
    }
    if (req.method === "DELETE") {
      files.delete(name);
      return answer(204);
    }
    if (url.searchParams.has("list-type")) {
      const from = Number(url.searchParams.get("continuation-token") ?? 0),
        all = [...files.keys()]
          .filter((k) => k.startsWith(url.searchParams.get("prefix")!))
          .sort();
      const keys = all.slice(from, from + page).map((k) => `<Key>${k}</Key>`);
      const more = from + page < all.length;
      return answer(
        200,
        `<ListBucketResult>${keys.join("")}${more ? `<NextContinuationToken>${from + page}</NextContinuationToken>` : ""}</ListBucketResult>`,
      );
    }
    const found = files.get(name);
    return found ? answer(200, found) : refuse(404, "NoSuchKey");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const login = {
    id: randomBytes(16).toString("hex"),
    secret: randomBytes(32).toString("hex"),
  };
  return {
    files,
    seen,
    env: {
      MEDIA_STORE: "r2",
      S3_ENDPOINT: "http://127.0.0.1:" + (server.address() as AddressInfo).port,
      S3_BUCKET: "pictures",
      S3_ACCESS_KEY_ID: login.id,
      S3_SECRET_ACCESS_KEY: login.secret,
    },
    // The next answers, before the storage works again.
    fail(times: number, status = 503, code = "ServiceUnavailable") {
      failures = Array.from({ length: times }, () => ({ status, code }));
    },
    close: () => new Promise((done) => server.close(done)),
  };
}
