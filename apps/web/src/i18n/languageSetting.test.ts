import { i18n } from "@lingui/core"
import { afterEach, describe, expect, it } from "vitest"

const LANGUAGE_SETTING_STORAGE_KEY = "oboku:language"

afterEach(function clearLanguageSetting() {
  localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)
})

describe("activateLanguageSetting", () => {
  it("activates the language stored on this device when the app starts", async () => {
    localStorage.setItem(LANGUAGE_SETTING_STORAGE_KEY, "fr")
    // The module reads the stored setting when it is first evaluated.
    const { activateLanguageSetting } = await import("./languageSetting")

    await activateLanguageSetting()

    expect(i18n.locale).toBe("fr")
    expect(document.documentElement.lang).toBe("fr")
  })
})
