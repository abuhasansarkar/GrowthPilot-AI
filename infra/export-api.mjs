import "dotenv/config";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
assert.equal(
  process.env.APP_ENV,
  "local",
  "Only export from a local QA server.",
);
const base = new URL(process.env.API_URL);
assert.equal(base.hostname, "127.0.0.1");
assert.equal(base.protocol, "http:");
const response = await fetch(new URL("/docs-json", base), {
  redirect: "error",
  signal: AbortSignal.timeout(10000),
});
assert.equal(response.status, 200);
const spec = await response.json();
assert.equal(spec.info.title, "GrowthPilot");
const operations = new Set();
const rows = [];
for (const [path, verbs] of Object.entries(spec.paths).sort(([a], [b]) =>
  a.localeCompare(b, "en"),
)) {
  for (const verb of ["get", "post", "patch", "put", "delete"]) {
    const op = verbs[verb];
    if (!op) continue;
    const name = verb.toUpperCase() + " " + path;
    assert.ok(
      op.operationId && !operations.has(op.operationId),
      name + " requires a unique operation ID",
    );
    operations.add(op.operationId);
    const names = (op.parameters ?? []).map(
      (p) => p.in + ":" + (p.in === "header" ? p.name.toLowerCase() : p.name),
    );
    assert.equal(
      names.length,
      new Set(names).size,
      name + " has repeated parameters",
    );
    const bearer = op.security?.some((s) => Array.isArray(s.bearer));
    const retry = op.parameters?.some(
      (p) =>
        p.in === "header" &&
        p.name.toLowerCase() === "idempotency-key" &&
        !p.required,
    );
    for (const [, param] of path.matchAll(/\{(\w+)\}/g))
      assert.ok(
        op.parameters?.some(
          (p) => p.in === "path" && p.required && p.name === param,
        ),
        name + " missing " + param,
      );
    assert.equal(
      op.responses.default?.$ref,
      "#/components/responses/ApiError",
      name,
    );
    const success = Object.entries(op.responses).filter(([code]) =>
      /^[23]\d\d$/.test(code),
    );
    assert.ok(success.length, name);
    for (const [status, reply] of success) {
      const media = Object.keys(reply.content ?? {});
      const redirect = status === "303" && reply.headers?.Location;
      assert.ok(redirect || media.length, name + " is missing a response");
      for (const type of media)
        assert.ok(
          Object.keys(reply.content[type].schema ?? {}).length,
          name + " " + type,
        );
      const query = (op.parameters ?? [])
        .filter((p) => p.in === "query")
        .map((p) => p.name + (p.required ? "" : "?"))
        .join(", ");
      rows.push(
        "| " +
          verb.toUpperCase() +
          " | `" +
          path +
          "` | " +
          (query || "—") +
          " | " +
          (bearer ? "Yes" : "—") +
          " | " +
          (retry ? "Yes" : "—") +
          " | " +
          status +
          " | " +
          (redirect ? "Location header" : media.join(", ")) +
          " |",
      );
    }
  }
}
assert.ok(operations.size >= 147);
const summary = [
  "# GrowthPilot response index",
  "",
  operations.size +
    " OpenAPI operations. A trailing question mark denotes an optional query parameter. Use the JSON schema for nested objects and alternatives. Bearer marks routes for signed-in app users. Other routes can require a browser session, link, signature or provider credentials. Replay marks support for the optional Idempotency-Key header.",
  "",
  "| Method | Path | Query | Bearer | Replay | HTTP | Successful response |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
];
await mkdir(".local", { recursive: true });
await writeFile(
  ".local/growthpilot.openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
await writeFile(".local/api-index.md", summary.join("\n"));
console.log(
  operations.size +
    " operations verified. Saved .local/growthpilot.openapi.json and .local/api-index.md.",
);
