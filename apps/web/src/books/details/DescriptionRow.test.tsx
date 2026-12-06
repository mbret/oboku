import type { BookMetadata } from "@oboku/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DescriptionRow } from "./DescriptionRow"

const { useBook } = vi.hoisted(() => ({ useBook: vi.fn() }))

vi.mock("../states", () => ({ useBook }))

afterEach(cleanup)

const renderRowForDescription = (description: string) => {
  const fileMetadata: BookMetadata = {
    type: "file",
    version: 5,
    metadata: { description },
  }
  useBook.mockReturnValue({ data: { _id: "book-1", metadata: [fileMetadata] } })

  return render(<DescriptionRow bookId="book-1" />)
}

describe("DescriptionRow", () => {
  it("renders only the allowed tags of an HTML description, without attributes, links, images, scripts or styles", () => {
    const { container } = renderRowForDescription(
      '<script>window.v = 1</script><p style="color: red" onclick="window.x = 1">Hi <b class="loud">bold</b> <a href="javascript:window.y = 1">there</a><img src="cover.png" onerror="window.z = 1"></p><script>window.w = 1</script><style>p { color: red }</style>',
    )

    expect(container.firstElementChild?.innerHTML).toBe(
      "<p>Hi <strong>bold</strong> there</p>",
    )
  })

  it("asks to refresh the metadata when the description has no text", () => {
    renderRowForDescription("<p>&nbsp;</p>")

    expect(screen.getByRole("alert").textContent).toBe(
      "No synopsis! Try to refresh metadata.",
    )
  })
})
