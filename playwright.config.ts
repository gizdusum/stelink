import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
const baseURL = `http://localhost:${PORT}`;

// Each run gets a fresh embedded database so tests never see old data.
const dataDir = process.env.STELINK_DATA_DIR ?? mkdtempSync(path.join(tmpdir(), "stelink-e2e-"));

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm build && pnpm --filter @stelink/web start -p ${PORT}`,
    url: baseURL,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      STELINK_DATA_DIR: dataDir,
      // The test server has no real secret; it generates a throwaway one.
      STELINK_ALLOW_GENERATED_SECRET: "1",
      // The browser tests cannot reach the Stellar testnet, so the wallet gate is covered by unit tests instead.
      STELINK_REQUIRE_WALLET: "0",
      // Nor can they write to Soroban; recording is covered by unit tests and a live run.
      STELINK_REGISTRY: "off",
      BETTER_AUTH_URL: baseURL,
    },
  },
});
