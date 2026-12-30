import { it, expect } from "vitest";
import { errorArea, errorSummary } from "../packages/providers/ops-metrics";
it("groups server errors without recording private route details", () => {
  expect(errorArea("/ready")).toBe("readiness");
  expect(errorArea("/api/auth/callback/private")).toBe("auth");
  expect(errorArea("/v1/workspaces/private/outcomes")).toBe("outcomes");
  expect(errorArea("/v1/workspaces/private/crm")).toBe("workspace");
  expect(errorArea("/private")).toBe("other");
});
it("retains pre-upgrade 5xx counts without misclassifying them", () => {
  const counts: Record<string, number> = {
    errors: 4,
    "errors:readiness": 1,
    "errors:workspace": 2,
  };
  expect(errorSummary((k) => counts[k] ?? 0)).toEqual({
    readiness: 1,
    workspace: 2,
    outcomes: 0,
    auth: 0,
    other: 0,
    unclassified: 1,
  });
});
