import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { page } from "vitest/browser"
import { AddBookFromConnectorDialog } from "./AddBookFromConnectorDialog"

const renderDialogAt = async (viewport: { width: number; height: number }) => {
  await page.viewport(viewport.width, viewport.height)

  render(
    <AddBookFromConnectorDialog
      onClose={function ignoreClose() {}}
      title="Add a book from WebDAV"
    >
      <div />
    </AddBookFromConnectorDialog>,
  )

  return screen.getByRole("dialog").getBoundingClientRect()
}

describe("AddBookFromConnectorDialog", () => {
  afterEach(function cleanUpDialog() {
    cleanup()
  })

  it("fills a phone screen", async () => {
    const phone = { width: 390, height: 844 }

    const { width, height } = await renderDialogAt(phone)

    expect({ width, height }).toEqual(phone)
  })

  it("leaves the page around it on a desktop screen", async () => {
    const desktop = { width: 1440, height: 900 }

    const { width, height } = await renderDialogAt(desktop)

    expect(width).toBeLessThan(desktop.width)
    expect(height).toBeLessThan(desktop.height)
  })
})
