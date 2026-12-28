import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { getReaderPreviewRoute } from "../../../reader/mode"
import { TestBookButton } from "./TestBookButton"

const mocks = vi.hoisted(function createMocks() {
  return { useIsApplyingLocally: vi.fn() }
})

vi.mock("../apply/useApplyLocally", function mockApplyLocally() {
  return { useIsApplyingLocally: mocks.useIsApplyingLocally }
})

const renderTestBookButton = (isApplyingLocally: boolean) => {
  mocks.useIsApplyingLocally.mockReturnValue(isApplyingLocally)

  render(
    <I18nProvider i18n={i18n}>
      <MemoryRouter>
        <TestBookButton bookId="book-id" />
      </MemoryRouter>
    </I18nProvider>,
  )

  return screen.getByRole("link", { name: "Test" })
}

describe("TestBookButton", function testTestBookButton() {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(function cleanUpTestBookButton() {
    cleanup()
    vi.clearAllMocks()
  })

  it("opens the book in preview", function openBookInPreview() {
    const button = renderTestBookButton(false)

    expect(button.getAttribute("href")).toBe(getReaderPreviewRoute("book-id"))
  })

  it("is enabled while the book is idle", function enableWhileIdle() {
    const button = renderTestBookButton(false)

    expect(button.getAttribute("aria-disabled")).toBeNull()
  })

  it("is disabled while local optimizations are applying", function disableWhileApplyingLocally() {
    const button = renderTestBookButton(true)

    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(mocks.useIsApplyingLocally).toHaveBeenCalledWith("book-id")
  })
})
