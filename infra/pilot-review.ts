import { readFileSync } from "node:fs";
import { reviewPilot } from "../packages/contracts/pilot-costs";
try {
  const file = process.argv[2] ?? "docs/qa/pilot-input.example.json";
  console.log(
    JSON.stringify(
      reviewPilot(JSON.parse(readFileSync(file, "utf8"))),
      null,
      2,
    ),
  );
} catch {
  console.error(
    "Invalid rehearsal worksheet. Check docs/qa/CLIENT-PILOT.md and enter only anonymous figures and codes.",
  );
  process.exitCode = 1;
}
