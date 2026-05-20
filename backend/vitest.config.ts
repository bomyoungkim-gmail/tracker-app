import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    setupFiles: ["./src/test/setup.ts"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
});
