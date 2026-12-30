import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import {
  advice,
  required,
  deploymentChecks,
} from "../packages/providers/environment";
// Checks a server's settings and names what is missing. It never prints a value.
const file = process.argv[2];
if (file && !existsSync(file)) {
  console.error("There is no file " + file + ".");
  process.exit(2);
}
const env = file ? parse(readFileSync(file)) : process.env;
type Rows = { name: string; problem: string }[];
// The compose file puts the database and Redis addresses together from these.
const passwords: Rows = ["POSTGRES_PASSWORD", "APP_PASSWORD", "REDIS_PASSWORD"]
  .filter((name) => file && !/^[A-Za-z0-9]{24,}$/.test(env[name] ?? ""))
  .map((name) => ({ name, problem: "needs 24 or more letters and numbers" }));
const found: Rows = [
  ...passwords,
  ...(file ? deploymentChecks(env) : []),
  ...required(
    file
      ? {
          ...env,
          APP_URL: env.DOMAIN ? "https://" + env.DOMAIN : "",
          DATABASE_URL: "postgresql://compose",
          REDIS_URL: "redis://compose",
        }
      : env,
    "api",
  ).map((f) =>
    file && f.name === "APP_URL"
      ? { name: "DOMAIN", problem: "needs your domain, without https" }
      : f,
  ),
];
function list(title: string, rows: Rows) {
  if (!rows.length) return;
  console.log("\n" + title);
  for (const r of rows) console.log("  " + r.name + " " + r.problem);
}
list("Fix before starting:", found);
list("Allowed, but read this first:", advice(env));
console.log(
  found.length
    ? "\nNot ready. " + found.length + " setting(s) to fix."
    : "\nThe required settings are complete.",
);
if (found.length) process.exitCode = 1;
