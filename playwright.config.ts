import { defineConfig, devices } from "@playwright/test";
import bcrypt from "bcryptjs";

process.env.E2E_ADMIN_PASSWORD ??= "admin";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  reporter: "html",
  use: { baseURL: "http://127.0.0.1:8787", trace: "on-first-retry" },
  webServer: {
    command: "npm start",
    url: "http://127.0.0.1:8787/api/v1/health",
    reuseExistingServer: true,
    timeout: 30_000,
    env: {
      NODE_ENV: "test",
      DATABASE_PATH: "/tmp/filecoin-budget-guard-playwright.sqlite",
      ADMIN_PASSWORD_HASH: bcrypt.hashSync("admin", 4),
      SESSION_SECRET: "playwright-session-secret",
      GUARD_TOKEN: "playwright-guard-token",
    },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
