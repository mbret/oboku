import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { activateLocale } from "../../i18n/activateLocale"
import { StatusChip } from "./StatusChip"

beforeAll(function activateFrench() {
  return activateLocale("fr")
})

afterEach(cleanup)

describe("StatusChip", () => {
  it("shows the status and the rating of the series in the app's language", () => {
    render(
      <I18nProvider i18n={i18n}>
        <StatusChip status="hiatus" rating={8.46} />
      </I18nProvider>,
    )

    expect(screen.getByText("En pause")).toBeTruthy()
    expect(screen.getByText("8,5")).toBeTruthy()
  })

  it("shows a series without a status as unknown", () => {
    render(
      <I18nProvider i18n={i18n}>
        <StatusChip />
      </I18nProvider>,
    )

    expect(screen.getByText("Inconnu")).toBeTruthy()
  })
})
