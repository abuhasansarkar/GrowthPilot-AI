import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  advice,
  deploymentChecks,
  required,
} from "../packages/providers/environment";
import { launchChecklist } from "../packages/providers/launch";
import {
  deleteObject,
  digestOf,
  endpoint,
  getObject,
  listObjects,
  putObject,
  sign,
  storage,
} from "../packages/providers/storage";
import { bucket } from "./bucket";
let store: Awaited<ReturnType<typeof bucket>>;
beforeAll(async () => {
  store = await bucket(2);
});
afterEach(() => {
  vi.unstubAllEnvs();
  store.files.clear();
  store.seen.length = 0;
});
afterAll(() => store.close());
const use = (over: Record<string, string> = {}) => {
  for (const [k, v] of Object.entries({
    APP_ENV: "local",
    ...store.env,
    ...over,
  }))
    vi.stubEnv(k, v);
};
const account = "0123456789abcdef".repeat(2),
  r2 = `https://${account}.r2.cloudflarestorage.com`;
const live = {
  MEDIA_STORE: "r2",
  S3_ENDPOINT: r2,
  S3_BUCKET: "growthpilot-media",
  S3_ACCESS_KEY_ID: "a".repeat(32),
  S3_SECRET_ACCESS_KEY: "b".repeat(64),
};
it("signs a request like the examples that Amazon publishes", () => {
  // Signature Version 4 examples for S3: list objects and bucket lifecycle.
  const login = {
    id: ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
    secret: ["wJalrXUtnFEMI", "K7MDENG", "bPxRfiCYEXAMPLEKEY"].join("/"),
  };
  const signature = (query: string) =>
    sign(
      "GET",
      new URL("https://examplebucket.s3.amazonaws.com/?" + query),
      digestOf(""),
      login,
      new Date("2013-05-24T00:00:00Z"),
      "us-east-1",
    ).Authorization.split("Signature=")[1];
  expect(signature("max-keys=2&prefix=J")).toBe(
    "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
  );
  expect(signature("lifecycle=")).toBe(
    "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543",
  );
});
it("accepts only the storage of Cloudflare, with or without the bucket name", () => {
  const at = (S3_ENDPOINT: string, APP_ENV = "production") =>
    endpoint({ ...live, APP_ENV, S3_ENDPOINT });
  expect(at(r2)).toBe(r2);
  expect(at(` ${r2}/growthpilot-media/ `)).toBe(r2);
  expect(at(`https://${account}.eu.r2.cloudflarestorage.com`)).toContain(".eu");
  for (const wrong of [
    "",
    "https://pub-1.r2.dev",
    r2.replace("https", "http"),
    r2 + "/another-bucket",
    r2 + ".example.net",
    "https://user:pass@" + account + ".r2.cloudflarestorage.com",
    "http://127.0.0.1:9000",
  ])
    expect(at(wrong), wrong).toBeNull();
  // A test server is possible on the computer of a developer only.
  expect(at("http://127.0.0.1:9000", "local")).toBe("http://127.0.0.1:9000");
  expect(storage({ ...live, S3_SECRET_ACCESS_KEY: " " })).toBeNull();
  expect(storage(live)).toMatchObject({ address: r2 + "/growthpilot-media" });
});
it("names wrong storage settings before a server starts", () => {
  const names = (env: Record<string, string>) =>
    required(env, "worker")
      .map((f) => f.name)
      .filter((n) => /^(S3_|MEDIA)/.test(n));
  expect(names({})).toEqual([]);
  expect(names({ MEDIA_STORE: "database" })).toEqual([]);
  expect(names({ MEDIA_STORE: "s3" })).toEqual(["MEDIA_STORE"]);
  expect(names({ MEDIA_STORE: "r2" })).toEqual([
    "S3_ENDPOINT",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
  ]);
  expect(names(live)).toEqual([]);
  expect(
    names({ ...live, S3_ENDPOINT: "http://127.0.0.1:9000", S3_BUCKET: "A b" }),
  ).toEqual(["S3_ENDPOINT", "S3_BUCKET"]);
  const area = (env: Record<string, string>) =>
    launchChecklist(env).find((row) => row.area === "Pictures")!.missing;
  expect(area({ ...live, S3_BUCKET: "" })).toEqual(["S3_BUCKET"]);
  expect(area(live)).toEqual([]);
  expect(advice(live).map((f) => f.name)).not.toContain("MEDIA_STORE");
  expect(advice({}).map((f) => f.name)).toContain("MEDIA_STORE");
  // The app can delete pictures, so its login must not open the backups too.
  const shared = (OFFSITE_BUCKET: string, OFFSITE_ENDPOINT = r2) =>
    deploymentChecks({ ...live, OFFSITE_BUCKET, OFFSITE_ENDPOINT }).some(
      (f) => f.name === "OFFSITE_BUCKET",
    );
  expect(shared("growthpilot-media")).toBe(true);
  expect(shared("backups")).toBe(false);
  // The same name at another company is another bucket.
  expect(shared("growthpilot-media", "https://s3.other.net")).toBe(false);
  expect(shared("growthpilot-media", "")).toBe(false);
});
it("stores, reads, lists and removes a file", async () => {
  use();
  const data = Buffer.from("picture");
  const digest = await putObject("media/a/1", data);
  expect(digest).toBe(digestOf(data));
  expect(await getObject("media/a/1", digest)).toEqual(data);
  for (const n of [2, 3, 4, 5]) await putObject("media/a/" + n, data);
  await putObject("check/1", data);
  // The answer comes in pages of two names.
  expect(await listObjects("media/")).toEqual(
    [1, 2, 3, 4, 5].map((n) => "media/a/" + n),
  );
  await deleteObject("media/a/1");
  await deleteObject("media/a/1");
  await expect(getObject("media/a/1", digest)).rejects.toMatchObject({
    code: "missing",
    status: 409,
  });
});
it("refuses a file that differs from the approved one", async () => {
  use();
  const digest = await putObject("media/a/1", Buffer.from("approved"));
  store.files.set("media/a/1", Buffer.from("exchanged"));
  await expect(getObject("media/a/1", digest)).rejects.toMatchObject({
    code: "changed",
    status: 409,
  });
  store.files.set("media/a/1", Buffer.alloc(20000001));
  await expect(getObject("media/a/1", digest)).rejects.toMatchObject({
    code: "changed",
  });
});
it("tries again after a short problem and then explains it without a login", async () => {
  use();
  const data = Buffer.from("picture");
  store.fail(1, 500, "InternalError");
  await putObject("media/a/1", data);
  expect(store.seen).toEqual(Array(2).fill("PUT /pictures/media/a/1"));
  store.fail(1, 429, "TooManyRequests");
  await getObject("media/a/1", digestOf(data));
  store.fail(2);
  await expect(putObject("media/a/2", data)).rejects.toMatchObject({
    code: "unavailable",
    status: 503,
    detail: "Cloudflare answered HTTP 503 ServiceUnavailable.",
  });
  expect(store.files.has("media/a/2")).toBe(false);
  // A refused login is not repeated.
  store.seen.length = 0;
  store.fail(1, 403, "SignatureDoesNotMatch");
  const refused = await putObject("media/a/2", data).catch((e: unknown) => e);
  expect(refused).toMatchObject({
    code: "setup",
    detail: "Cloudflare answered HTTP 403 SignatureDoesNotMatch.",
  });
  expect(store.seen).toHaveLength(1);
  use({ S3_BUCKET: "another" });
  await expect(getObject("media/a/1", "")).rejects.toMatchObject({
    code: "setup",
    detail: "Cloudflare answered HTTP 404 NoSuchBucket.",
  });
  use({ S3_ENDPOINT: "http://127.0.0.1:10" });
  const silent = await putObject("media/a/2", data).catch((e: unknown) => e);
  expect(silent).toMatchObject({
    code: "unavailable",
    detail: "Cloudflare did not answer (ECONNREFUSED).",
  });
  // This is how Cloudflare refuses an account ID that does not exist.
  vi.stubGlobal("fetch", async () => {
    throw Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE" },
    });
  });
  await expect(putObject("media/a/2", data)).rejects.toMatchObject({
    detail: "Cloudflare does not know this account. Check S3_ENDPOINT.",
  });
  vi.unstubAllGlobals();
  use({ S3_BUCKET: "" });
  await expect(deleteObject("media/a/1")).rejects.toMatchObject({
    code: "setup",
  });
  for (const e of [refused, silent])
    for (const secret of [
      store.env.S3_ACCESS_KEY_ID,
      store.env.S3_SECRET_ACCESS_KEY,
      "127.0.0.1",
    ])
      expect(JSON.stringify(e) + String(e)).not.toContain(secret);
});
it("gives a slow upload time and ends before the website stops waiting", async () => {
  use();
  const waits = vi.spyOn(AbortSignal, "timeout");
  store.fail(2);
  await putObject("media/a/1", Buffer.from("x")).catch(() => {});
  store.fail(2);
  await getObject("media/a/1", "").catch(() => {});
  // One limit for both attempts of an upload, and one for each reading.
  expect(waits.mock.calls).toEqual([[25000], [12000], [12000]]);
  waits.mockRestore();
});
it("never follows a redirect with a signed request", async () => {
  let reached = false;
  const other = createServer((req, res) => {
    reached ||= req.url === "/stolen";
    res.writeHead(307, { Location: "/stolen" }).end();
  });
  await new Promise<void>((done) => other.listen(0, "127.0.0.1", done));
  use({
    S3_ENDPOINT: "http://127.0.0.1:" + (other.address() as AddressInfo).port,
  });
  await expect(getObject("media/a/1", "")).rejects.toMatchObject({
    code: "unavailable",
  });
  expect(reached).toBe(false);
  await new Promise((done) => other.close(done));
});
