// Reads the log of the contract check and compares it with the exported API
// document. Fails when a real answer did not match its documented shape.
// usage: node infra/contract-report.mjs <log>
import { existsSync, readFileSync } from "node:fs";
const file = process.argv[2] ?? process.env.CONTRACT_LOG;
if (!file) throw Error("Name the log file of the contract check.");
// Without an exported document only the compared answers are reported.
const spec = ".local/growthpilot.openapi.json";
const known = new Set(
  Object.entries(
    existsSync(spec) ? JSON.parse(readFileSync(spec)).paths : {},
  ).flatMap(([path, verbs]) =>
    Object.keys(verbs).map((v) => v.toUpperCase() + " " + path),
  ),
);
const seen = new Map(),
  wrong = new Map();
for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
  const { op, ok, issues, statusCode } = JSON.parse(line);
  const name = op.replace(/:(\w+)/g, "{$1}");
  seen.set(name, (seen.get(name) ?? 0) + 1);
  if (!ok)
    for (const issue of issues)
      wrong.set(
        name + " " + statusCode + "  " + issue,
        (wrong.get(name + " " + statusCode + "  " + issue) ?? 0) + 1,
      );
}
const unseen = [...known].filter((name) => !seen.has(name));
const calls = [...seen.values()].reduce((a, b) => a + b, 0);
console.log(
  `${calls} answers of ${seen.size} operations compared.` +
    (known.size ? ` ${unseen.length} operations not called.` : ""),
);
if (unseen.length) console.log("Not called:\n  " + unseen.join("\n  "));
if (wrong.size) {
  console.error("Different from the document:");
  for (const [issue, n] of wrong) console.error(`  ${n}x ${issue}`);
  process.exit(1);
}
