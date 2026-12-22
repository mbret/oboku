import { defineConfig } from "vitest/config"

export default defineConfig({
  ssr: {
    resolve: {
      conditions: ["source"],
    },
  },
  test: {
    globals: true,
    include: ["src/**/*.spec.ts"],
    coverage: {
      include: ["src/**/*.ts"],
    },
  },
})
