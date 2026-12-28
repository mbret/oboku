import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type { SyncReportEntryDto } from "@oboku/shared"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { UseQueryResult } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, assert, beforeAll, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../i18n/activateLocale"
import type { SyncReport } from "./useSyncReports"

type SyncReportsQuery = Pick<
  UseQueryResult<SyncReport[]>,
  "data" | "isError" | "isPending" | "fetchStatus"
>

const { useSyncReports } = vi.hoisted(function createSyncReportsMock() {
  return { useSyncReports: vi.fn<() => SyncReportsQuery>() }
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

const createLoadedQuery = (syncReports: SyncReport[]): SyncReportsQuery => ({
  data: syncReports,
  isError: false,
  isPending: false,
  fetchStatus: "idle",
})

const renderScreen = (syncReportsQuery: SyncReportsQuery) => {
  useSyncReports.mockReturnValue(syncReportsQuery)

  return render(<LibrarySyncsReportsScreen />, {
    wrapper: function withBoundedHeight({ children }: { children: ReactNode }) {
      return (
        <I18nProvider i18n={i18n}>
          <div
            style={{ height: 600, display: "flex", flexDirection: "column" }}
          >
            {children}
          </div>
        </I18nProvider>
      )
    },
  })
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

afterEach(function unmountScreenAndClearMocks() {
  cleanup()
  vi.clearAllMocks()
})

describe("LibrarySyncsReportsScreen", () => {
  it("shows the lines of a report only once its details are open", async () => {
    const oneBookCreated = { ...noCounts, added: 1 }

    renderScreen(
      createLoadedQuery([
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
      ]),
    )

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
    expect(screen.getAllByText("1 book created")).toHaveLength(2)
    expect(screen.queryByText("Dune")).toBeNull()
    expect(screen.queryByText("Emma")).toBeNull()

    fireEvent.click(secondReportButton)

    await screen.findByText("Emma")
    expect(
      screen
        .getByRole("button", { name: "Hide details" })
        .getAttribute("aria-expanded"),
    ).toBe("true")
    expect(screen.getAllByText("1 book created")).toHaveLength(2)
    expect(screen.queryByText("Dune")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Hide details" }))

    await waitFor(function expectBothReportsClosed() {
      expect(
        screen.getAllByRole("button", { name: "Show details" }),
      ).toHaveLength(2)
    })
    expect(screen.queryByText("Emma")).toBeNull()
  })

  it("counts each kind of item with its plural", async () => {
    renderScreen(
      createLoadedQuery([
        {
          ...createSyncReport(1, [], { ...noCounts, added: 3 }),
          obokucollection: { ...noCounts, added: 2, updated: 1 },
        },
      ]),
    )

    expect(await screen.findByText("3 books created")).toBeTruthy()
    expect(screen.getByText("2 shelves created")).toBeTruthy()
    expect(screen.getByText("1 shelf updated")).toBeTruthy()
  })

  it("offers no details for a report without lines", async () => {
    renderScreen(
      createLoadedQuery([
        createSyncReport(1, [
          { rx_model: "book", id: "book-1", deleted: true },
        ]),
      ]),
    )

    await screen.findByRole("heading", { level: 2 })

    expect(screen.queryByRole("button", { name: "Show details" })).toBeNull()
  })

  it.each([
    [
      "fail to load",
      {
        data: undefined,
        isError: true,
        isPending: false,
        fetchStatus: "idle",
      } satisfies SyncReportsQuery,
      function getFetchErrorAlert() {
        return screen.getByText(
          /Something went wrong while loading your reports/,
        )
      },
    ],
    [
      "are paused offline",
      {
        data: undefined,
        isError: false,
        isPending: true,
        fetchStatus: "paused",
      } satisfies SyncReportsQuery,
      function getUnavailableAlert() {
        return screen.getByText(/Your reports can't be loaded right now/)
      },
    ],
    [
      "wait for the session",
      {
        data: undefined,
        isError: false,
        isPending: true,
        fetchStatus: "idle",
      } satisfies SyncReportsQuery,
      function getSkeletonLoader() {
        return screen.getByRole("status", { name: "Loading reports" })
      },
    ],
  ])(
    "shows its state while the reports %s, and never says there are none",
    (_, syncReportsQuery, getStateAlert) => {
      renderScreen(syncReportsQuery)

      expect(getStateAlert()).toBeTruthy()
      expect(screen.queryByText(/You don't have any reports yet/)).toBeNull()
    },
  )
})
