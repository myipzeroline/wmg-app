import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Database tests run against TEST_DATABASE_URL: a disposable MariaDB holding both apps' schema (the back office's
// migrations applied), which the tests write to and empty. They are skipped when it is not set, and this app's own
// DATABASE_URL (the live database) is never handed to a test.
const testDb = process.env.TEST_DATABASE_URL;

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // server-only throws outside React Server Components; tests run server code directly.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    env: testDb ? { DATABASE_URL: testDb, ALLOW_DB_RESET: "yes-destroy-data" } : { DATABASE_URL: "" },
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
