import type { SyncReportEntryDto } from "@oboku/shared"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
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

const createSyncReport = (items: SyncReportEntryDto[]): SyncReport => ({
  report: {
    id: 1,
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
  book: noCounts,
  tag: noCounts,
  link: noCounts,
  obokucollection: noCounts,
  datasource: noCounts,
})

const renderScreen = (syncReport: SyncReport) => {
  useSyncReports.mockReturnValue({ data: [syncReport], isLoading: false })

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

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("LibrarySyncsReportsScreen", () => {
  it("shows the lines of a report only once its details are open", async () => {
    renderScreen(
      createSyncReport([
        { rx_model: "book", id: "book-1", label: "Dune", added: true },
      ]),
    )

    const showDetailsButton = await screen.findByRole("button", {
      name: "Show details",
    })

    expect(showDetailsButton.getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByText("Dune")).toBeNull()

    fireEvent.click(showDetailsButton)

    expect(await screen.findByText("Dune")).toBeDefined()

    fireEvent.click(screen.getByRole("button", { name: "Hide details" }))

    expect(
      (
        await screen.findByRole("button", { name: "Show details" })
      ).getAttribute("aria-expanded"),
    ).toBe("false")
    expect(screen.queryByText("Dune")).toBeNull()
  })

  it("offers no details for a report without lines", async () => {
    renderScreen(
      createSyncReport([{ rx_model: "book", id: "book-1", deleted: true }]),
    )

    await screen.findByRole("heading", { level: 2 })

    expect(screen.queryByRole("button", { name: "Show details" })).toBeNull()
  })
})
