import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { activateLocale } from "../../../i18n/activateLocale"
import { LinkProviderContent } from "./LinkProviderContent"

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

afterEach(cleanup)

const renderModifiedAt = (modifiedAt: string) =>
  render(
    <I18nProvider i18n={i18n}>
      <LinkProviderContent metadata={{ type: "link", modifiedAt }} />
    </I18nProvider>,
  )

describe("LinkProviderContent, the date of the file", () => {
  it("shows the date and time in the app language", () => {
    renderModifiedAt(new Date(2026, 10, 10, 15, 30).toISOString())

    expect(screen.getByText(/^11\/10\/26, 3:30\sPM$/)).toBeTruthy()
  })

  it("shows a date that it cannot read as the source sent it", () => {
    renderModifiedAt("yesterday at noon")

    expect(screen.getByText("yesterday at noon")).toBeTruthy()
  })
})
