import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { activateLanguageSetting } from "../i18n/languageSetting"
import { SettingsScreen } from "./SettingsScreen"

const LANGUAGE_SETTING_STORAGE_KEY = "oboku:language"

beforeAll(function activateBrowserLanguage() {
  localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)

  return activateLanguageSetting()
})

afterEach(function clearLanguageSetting() {
  cleanup()
  localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)
})

describe("SettingsScreen", () => {
  it("switches the language on this device, then back to the browser's", async () => {
    render(
      <I18nProvider i18n={i18n}>
        <MemoryRouter>
          <SettingsScreen />
        </MemoryRouter>
      </I18nProvider>,
    )

    expect(
      screen.getByRole("button", { name: "Language Default (English)" }),
    ).toBeTruthy()

    await userEvent.click(screen.getByText("Language"))
    await userEvent.click(screen.getByRole("button", { name: "Français" }))

    expect(
      await screen.findByRole("button", { name: "Langue Français" }),
    ).toBeTruthy()
    expect(document.documentElement.lang).toBe("fr")
    expect(localStorage.getItem(LANGUAGE_SETTING_STORAGE_KEY)).toBe("fr")

    await userEvent.click(screen.getByText("Langue"))
    await userEvent.click(
      screen.getByRole("button", { name: /Par défaut \(English\)/ }),
    )

    expect(
      await screen.findByRole("button", { name: "Language Default (English)" }),
    ).toBeTruthy()
    expect(document.documentElement.lang).toBe("en")
    expect(localStorage.getItem(LANGUAGE_SETTING_STORAGE_KEY)).toBeNull()
  })
})
