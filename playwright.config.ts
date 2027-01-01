import { defineConfig } from "@playwright/test";

// E2E needs the local Supabase stack running and seeded: `npm run db:start && npm run db:reset`.
// The tests write loads, so they start their own server on the local database, on a port of its own:
// `npm run dev` on port 3000 works with the live one. Stop it first (one dev server per folder).
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`,
    viewport: { width: 1500, height: 900 },
    trace: "retain-on-failure",
  },
  // E2E_BASE_URL: test a server that is already running (it must be on the local database)
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: `npm run dev:local -- -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
