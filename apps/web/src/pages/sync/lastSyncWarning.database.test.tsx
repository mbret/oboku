import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { ObokuErrorCode, type LibrarySyncDocType } from "@oboku/shared"
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
} from "@testing-library/react"
import { Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DialogProvider } from "../../common/dialogs/DialogProvider"
import { HttpClientApiProvider } from "../../http/HttpClientApiProvider"
import { activateLocale } from "../../i18n/activateLocale"
import { ROUTES } from "../../navigation/routes"
import { openAppTestDatabase } from "../../rxdb/appDatabase.fixture"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { LibrarySyncDetailsScreen } from "./LibrarySyncDetailsScreen"
import { LibrarySyncsListScreen } from "./LibrarySyncsListScreen"

// A relative address reaches the Vite server, whose HTML fallback makes Vite
// optimize the app's dependencies and reload the tests that are running.
vi.mock("../../config/useConfig", function mockConfig() {
  return { useConfig: () => ({ data: { API_URL: "https://api.oboku.test" } }) }
})

const WAIT_ON_A_LOADED_RUNNER_MS = 5_000

configure({ asyncUtilTimeout: WAIT_ON_A_LOADED_RUNNER_MS })

async function renderSyncOfComics(
  latestSync: Partial<
    Pick<LibrarySyncDocType, "lastSyncErrorCode" | "syncStatus">
  > = {},
) {
  await activateLocale("en")
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  await database.datasource.post({
    type: "opds",
    name: "Comics",
    data_v2: {
      connectorId: "connector",
      feedUrl: "https://catalog.example.com/opds",
    },
    lastSyncedAt: Date.parse("2026-12-01T10:00:00.000Z"),
    lastSyncWarningCode: "crawl-limit-reached",
    syncStatus: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    modifiedAt: null,
    ...latestSync,
  })
  window.history.replaceState(null, "", ROUTES.SYNC_LIBRARY_SYNCS)

  render(
    <DatabaseWrapper>
      <HttpClientApiProvider>
        <I18nProvider i18n={i18n}>
          <ThemeProvider>
            <DialogProvider>
              <NavigationRouter>
                <Routes>
                  <Route
                    path={ROUTES.SYNC_LIBRARY_SYNCS}
                    element={<LibrarySyncsListScreen />}
                  />
                  <Route
                    path={ROUTES.LIBRARY_SYNC_DETAILS}
                    element={<LibrarySyncDetailsScreen />}
                  />
                </Routes>
              </NavigationRouter>
            </DialogProvider>
          </ThemeProvider>
        </I18nProvider>
      </HttpClientApiProvider>
    </DatabaseWrapper>,
  )
}

const CRAWL_LIMIT_WARNING = /The catalog is larger than one sync can read/

describe("the warning of the last sync", () => {
  afterEach(() => {
    cleanup()
  })

  it("shows in the list of library syncs and on the details screen", async () => {
    await renderSyncOfComics()

    await screen.findByText(CRAWL_LIMIT_WARNING)
    fireEvent.click(screen.getByText("Comics"))

    await screen.findByRole("button", { name: "Sync now" })
    expect(screen.getByText(CRAWL_LIMIT_WARNING)).toBeDefined()
  })

  it("gives way to the error of a later sync that failed", async () => {
    await renderSyncOfComics({
      lastSyncErrorCode: ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL,
    })

    await screen.findByText(/Sync did not succeed/)
    expect(screen.queryByText(CRAWL_LIMIT_WARNING)).toBeNull()
    fireEvent.click(screen.getByText("Comics"))

    await screen.findByText(/Last sync did not succeed/)
    expect(screen.queryByText(CRAWL_LIMIT_WARNING)).toBeNull()
  })

  it("gives way to a sync in progress", async () => {
    await renderSyncOfComics({ syncStatus: "fetching" })

    await screen.findByText(/Syncing\.\.\./)
    expect(screen.queryByText(CRAWL_LIMIT_WARNING)).toBeNull()
    fireEvent.click(screen.getByText("Comics"))

    await screen.findByText(/Synchronizing\./)
    expect(screen.queryByText(CRAWL_LIMIT_WARNING)).toBeNull()
  })
})
