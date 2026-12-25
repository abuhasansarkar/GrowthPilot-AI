import "dotenv/config";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 45000,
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
