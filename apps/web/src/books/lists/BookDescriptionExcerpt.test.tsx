import { ThemeProvider } from "@mui/material"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { theme } from "../../theme/theme"
import { BookDescriptionExcerpt } from "./BookDescriptionExcerpt"

const LONG_DESCRIPTION =
  "<p>Ishmael signs on to the whaler Pequod and learns that its captain, Ahab, has one goal: to hunt down the white whale that took his leg, whatever the cost to his crew.</p>"

afterEach(cleanup)

const renderInFreeHeight = (description: string, freeHeight: number) =>
  render(
    <ThemeProvider theme={theme}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: 200,
          height: freeHeight,
        }}
      >
        <BookDescriptionExcerpt description={description} />
      </div>
    </ThemeProvider>,
  )

const countVisibleLines = (element: HTMLElement) =>
  Math.round(
    element.getBoundingClientRect().height /
      Number.parseFloat(getComputedStyle(element).lineHeight),
  )

describe("BookDescriptionExcerpt", () => {
  it.each([
    { freeHeight: 10, lines: 0 },
    { freeHeight: 30, lines: 1 },
    { freeHeight: 200, lines: 2 },
  ])(
    "shows $lines whole lines in a free height of $freeHeight px",
    ({ freeHeight, lines }) => {
      renderInFreeHeight(LONG_DESCRIPTION, freeHeight)

      expect(countVisibleLines(screen.getByText(/^Ishmael signs on/))).toBe(
        lines,
      )
    },
  )

  it("renders nothing for a description without text", () => {
    const { container } = renderInFreeHeight("<p>&nbsp;</p>", 200)

    expect(container.firstElementChild?.childElementCount).toBe(0)
  })
})
