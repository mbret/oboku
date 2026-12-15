import { defineConfig } from "vitest/config"
import { headlessChromium } from "../../config/vitest.browser.ts"

export default defineConfig({
  test: {
    browser: headlessChromium,
  },
})
