import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { links } from "@oboku/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { WebdavRequirementsAlert } from "./WebdavRequirementsAlert"
import { activateLocale } from "../../../i18n/activateLocale"

describe("WebdavRequirementsAlert", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
  })

  it("opens the connector docs in a new tab, so the form keeps what the user typed", () => {
    render(
      <I18nProvider i18n={i18n}>
        <WebdavRequirementsAlert />
      </I18nProvider>,
    )

    const readThis = screen.getByRole("link", { name: "read this" })

    expect(readThis.getAttribute("href")).toBe(links.documentationConnectors)
    expect(readThis.getAttribute("target")).toBe("_blank")
  })
})
