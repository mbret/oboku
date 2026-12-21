import { defineConfig, mergeConfig } from "vitest/config"
import { playwright } from "@vitest/browser-playwright"
import viteConfig from "./vite.config"

export default defineConfig((env) =>
  mergeConfig(viteConfig(env), {
    test: {
      browser: {
        enabled: true,
        headless: true,
        screenshotFailures: false,
        provider: playwright({
          launchOptions: { executablePath: "/opt/pw-browsers/chromium" },
          contextOptions: { permissions: ["clipboard-write"] },
        }),
        instances: [{ browser: "chromium" }],
      },
    },
  }),
)
