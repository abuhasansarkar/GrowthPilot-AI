import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { connectionReport } from "../packages/providers/connections";
import { launchChecklist } from "../packages/providers/launch";
const args = process.argv.slice(2);
function main() {
  const pilot = args[0] === "--pilot";
  if (pilot) args.shift();
  const offline = args.length === 0;
  if (!offline && (args.length !== 2 || args[0] !== "--file" || !args[1])) {
    console.error("Usage: pnpm launch:check [--pilot] [--file path]");
    process.exitCode = 2;
    return;
  }
  let env: Record<string, string> = {};
  if (!offline) {
    try {
      env = parse(readFileSync(args[1]!));
    } catch {
      console.error("Could not read the selected settings file.");
      process.exitCode = 2;
      return;
    }
  }
  const checklist = launchChecklist(env, pilot ? "pilot" : "general");
  if (pilot)
    console.log(
      "Private pilot review. Invite-only registration and an explicit email list required.",
    );
  console.log(
    offline
      ? "Planning mode. No settings file read."
      : "Offline configuration review. Values hidden.",
  );
  for (const item of checklist) {
    console.log("\n" + item.area);
    if (item.missing.length)
      console.log(
        "  " +
          (offline ? "Prepare" : "Review") +
          "  " +
          item.missing.join(", "),
      );
    console.log("  Manual check  " + item.verify);
  }
  const words = {
    off: "Not set up",
    incomplete: "Incomplete",
    test: "Ready for the test workspace",
    live: "Live",
  };
  console.log("\nConnections (each one is optional)");
  for (const c of connectionReport(env)) {
    console.log("\n  " + c.name + ": " + words[c.state]);
    if (c.missing.length) console.log("    Set  " + c.missing.join(", "));
    if (c.state !== "live")
      console.log("    Then  " + c.flag + "=true after: " + c.before);
    for (const a of c.addresses) console.log("    " + a.label + "  " + a.url);
  }
  const count = checklist.filter((x) => x.missing.length).length;
  console.log(
    "\nNo service contacted. Manual acceptance and live verification remain required.",
  );
  if (!offline && count) process.exitCode = 1;
}
main();
