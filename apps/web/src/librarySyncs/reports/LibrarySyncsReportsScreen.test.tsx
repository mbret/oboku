import type { SyncReportEntryDto } from "@oboku/shared"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, assert, describe, expect, it, vi } from "vitest"
import type { SyncReport } from "./useSyncReports"

const { useSyncReports } = vi.hoisted(function createSyncReportsMock() {
  return {
    useSyncReports:
      vi.fn<() => { data: SyncReport[] | undefined; isLoading: boolean }>(),
  }
})

vi.mock("./useSyncReports", function mockSyncReports() {
  return { useSyncReports }
})

import { LibrarySyncsReportsScreen } from "./LibrarySyncsReportsScreen"

const noCounts = { added: 0, deleted: 0, updated: 0, fetchedMetadata: 0 }

const createSyncReport = (
  id: number,
  items: SyncReportEntryDto[],
  bookCounts = noCounts,
): SyncReport => ({
  report: {
    id,
    created_at: "2026-04-06T19:00:00.000Z",
    ended_at: "2026-04-06T19:01:00.000Z",
    state: "success",
    error_code: null,
    report: items,
    datasource_id: "library-sync",
    user_name: "reader@example.com",
    has_different_provider_credentials: false,
  },
  createdAt: new Date("2026-04-06T19:00:00.000Z"),
  endedAt: new Date("2026-04-06T19:01:00.000Z"),
  book: bookCounts,
  tag: noCounts,
  link: noCounts,
  obokucollection: noCounts,
  datasource: noCounts,
})

const renderScreen = (syncReports: SyncReport[]) => {
  useSyncReports.mockReturnValue({ data: syncReports, isLoading: false })

  return render(<LibrarySyncsReportsScreen />, {
    wrapper: function withBoundedHeight({ children }: { children: ReactNode }) {
      return (
        <div style={{ height: 600, display: "flex", flexDirection: "column" }}>
          {children}
        </div>
      )
    },
  })
}

afterEach(function unmountScreenAndClearMocks() {
  cleanup()
  vi.clearAllMocks()
})

describe("LibrarySyncsReportsScreen", () => {
  it("shows the lines of a report only once its details are open", async () => {
    const oneBookCreated = { ...noCounts, added: 1 }

    renderScreen([
      createSyncReport(
        1,
        [{ rx_model: "book", id: "book-1", label: "Dune", added: true }],
        oneBookCreated,
      ),
      createSyncReport(
        2,
        [{ rx_model: "book", id: "book-2", label: "Emma", added: true }],
        oneBookCreated,
      ),
    ])

    const [firstReportButton, secondReportButton] = await waitFor(
      function findTheShowDetailsButtonOfEachReport() {
        const showDetailsButtons = screen.getAllByRole("button", {
          name: "Show details",
        })

        expect(showDetailsButtons).toHaveLength(2)

        return showDetailsButtons
      },
    )

    assert(firstReportButton && secondReportButton)
    expect(firstReportButton.getAttribute("aria-expanded")).toBe("false")
    expect(secondReportButton.getAttribute("aria-expanded")).toBe("false")
    expect(screen.getAllByText("1 book(s) created")).toHaveLength(2)
    expect(screen.queryByText("Dune")).toBeNull()
    expect(screen.queryByText("Emma")).toBeNull()

    fireEvent.click(secondReportButton)

    await screen.findByText("Emma")
    expect(
      screen
        .getByRole("button", { name: "Hide details" })
        .getAttribute("aria-expanded"),
    ).toBe("true")
    expect(screen.getAllByText("1 book(s) created")).toHaveLength(2)
    expect(screen.queryByText("Dune")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Hide details" }))

    await waitFor(function expectBothReportsClosed() {
      expect(
        screen.getAllByRole("button", { name: "Show details" }),
      ).toHaveLength(2)
    })
    expect(screen.queryByText("Emma")).toBeNull()
  })

  it("offers no details for a report without lines", async () => {
    renderScreen([
      createSyncReport(1, [{ rx_model: "book", id: "book-1", deleted: true }]),
    ])

    await screen.findByRole("heading", { level: 2 })

    expect(screen.queryByRole("button", { name: "Show details" })).toBeNull()
  })
})
