import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    // Exclude renderer UI tests — they need a browser environment
    include: ["src/**/*.test.ts"],
    exclude: ["src/renderer/**"],
  },
});
