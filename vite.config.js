import { defineConfig } from "vite";

export default defineConfig({
  base: "/faceboard-widget/",
  test: {
    include: ["tests/**/*.test.js"],
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: ["src/domain.js", "src/auth.js"],
      all: true,
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
