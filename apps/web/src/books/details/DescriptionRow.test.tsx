import type { BookMetadata } from "@oboku/shared"
import { cleanup, render } from "@testing-library/react"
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
  it("shows the paragraphs and emphasis of an HTML description, without its tags", () => {
    const { container } = renderRowForDescription(
      "<p><i>Treasure Island</i> invented <b>pirates</b>.</p><p>Peg legs and parrots.</p>",
    )

    expect(container.querySelectorAll("p")).toHaveLength(2)
    expect(container.querySelector("em")?.textContent).toBe("Treasure Island")
    expect(container.querySelector("strong")?.textContent).toBe("pirates")
    expect(container.textContent).toBe(
      "Treasure Island invented pirates.Peg legs and parrots.",
    )
  })

  it("renders no attribute, link, image, script or style of an HTML description", () => {
    const { container } = renderRowForDescription(
      '<script>window.v = 1</script><p style="color: red" onclick="window.x = 1">Hi <a href="javascript:window.y = 1">there</a><img src="cover.png" onerror="window.z = 1"></p><script>window.w = 1</script><style>p { color: red }</style>',
    )
    const description = container.firstElementChild

    expect(description?.querySelectorAll("*")).toHaveLength(1)
    expect(description?.querySelector("p")?.attributes).toHaveLength(0)
    expect(description?.textContent).toBe("Hi there")
  })

  it("shows a plain-text description as written, with its line breaks", () => {
    const { container } = renderRowForDescription(
      "Press <Ctrl> to skip.\nThen press <Enter>.",
    )

    expect(container.firstElementChild?.innerHTML).toBe(
      "Press &lt;Ctrl&gt; to skip.<br>Then press &lt;Enter&gt;.",
    )
  })
})
