import type { Messages } from "@lingui/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { changeLanguageSetting, followLanguageSetting } from "./languageSetting"
import type { SupportedLocale } from "./supportedLocales"

const LANGUAGE_SETTING_STORAGE_KEY = "oboku:language"

const { loadLocaleCatalog, activateLocaleCatalog } = vi.hoisted(
  function createCatalogSpies() {
    return {
      loadLocaleCatalog:
        vi.fn<(locale: SupportedLocale) => Promise<Messages>>(),
      activateLocaleCatalog:
        vi.fn<(locale: SupportedLocale, messages: Messages) => void>(),
    }
  },
)

vi.mock("./activateLocale", function mockCatalogs() {
  return { loadLocaleCatalog, activateLocaleCatalog, activateLocale: vi.fn() }
})

afterEach(function clearLanguageSetting() {
  localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)
})

describe("followLanguageSetting", () => {
  it("activates only the latest choice when an earlier catalog loads last", async () => {
    const englishMessages = { greeting: "Hello" }
    const frenchCatalog = Promise.withResolvers<Messages>()
    loadLocaleCatalog.mockImplementation(function loadCatalog(locale) {
      return locale === "fr"
        ? frenchCatalog.promise
        : Promise.resolve(englishMessages)
    })
    changeLanguageSetting("en")
    await followLanguageSetting()

    changeLanguageSetting("fr")
    changeLanguageSetting("en")
    frenchCatalog.resolve({ greeting: "Bonjour" })
    await frenchCatalog.promise

    expect(loadLocaleCatalog).toHaveBeenCalledWith("fr")
    expect(activateLocaleCatalog).toHaveBeenLastCalledWith(
      "en",
      englishMessages,
    )
    expect(activateLocaleCatalog).not.toHaveBeenCalledWith(
      "fr",
      expect.anything(),
    )
  })

  it("follows later choices after a catalog fails to load", async () => {
    const englishMessages = { greeting: "Hello" }
    const frenchCatalog = Promise.withResolvers<Messages>()
    loadLocaleCatalog.mockImplementation(function loadCatalog(locale) {
      return locale === "fr"
        ? frenchCatalog.promise
        : Promise.resolve(englishMessages)
    })
    changeLanguageSetting("en")
    await followLanguageSetting()
    activateLocaleCatalog.mockClear()

    changeLanguageSetting("fr")
    frenchCatalog.reject(new Error("Failed to fetch the catalog"))
    await frenchCatalog.promise.catch(function ignoreCatalogError() {})
    changeLanguageSetting("en")

    await vi.waitFor(function expectEnglishActivated() {
      expect(activateLocaleCatalog).toHaveBeenCalledWith("en", englishMessages)
    })
  })
})
