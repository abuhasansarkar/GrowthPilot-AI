import "dotenv/config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 45000,
  // GitHub shows the name of a failed test next to the run, also without a sign-in.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: process.env.APP_URL,
    channel: process.platform === "win32" ? "chrome" : undefined,
    reducedMotion: "reduce",
  },
  webServer: {
    command: "node infra/start.mjs --preview",
    url: process.env.API_URL + "/ready",
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
