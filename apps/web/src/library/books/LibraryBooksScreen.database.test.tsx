import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults } from "@oboku/shared"
import type { CSSProperties } from "react"
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
} from "@testing-library/react"
import { BrowserRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { DialogProvider } from "../../common/dialogs/DialogProvider"
import { activateLocale } from "../../i18n/activateLocale"
import { LeaveScreenLink } from "../../navigation/historyOverlays"
import { ROUTES } from "../../navigation/routes"
import { openAppTestDatabase } from "../../rxdb/appDatabase.fixture"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { LibraryTopTabNavigator } from "../LibraryTopTabNavigator"
import { LibraryBooksScreen } from "./LibraryBooksScreen"

// A relative cover address reaches the Vite server, whose HTML fallback makes
// Vite optimize the app's dependencies and reload the tests that are running.
vi.mock("../../config/useConfig", function mockConfig() {
  return { useConfig: () => ({ data: { API_URL: "https://api.oboku.test" } }) }
})

const phoneSizedScreenStyle = {
  display: "flex",
  flexDirection: "column",
  height: 800,
} satisfies CSSProperties

const WAIT_ON_A_LOADED_RUNNER_MS = 5_000

configure({ asyncUtilTimeout: WAIT_ON_A_LOADED_RUNNER_MS })

const pageBeforeLibrary = "/start"
const pageOutsideLibrary = "/elsewhere"

type AppTestDatabase = Awaited<ReturnType<typeof openAppTestDatabase>>

async function openLibraryWithDuneAndEmma() {
  await activateLocale("en")
  const appTestDatabase = await openAppTestDatabase()
  const dune = await appTestDatabase.database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Dune" }],
  })
  await appTestDatabase.database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Emma" }],
  })

  window.history.replaceState(null, "", pageBeforeLibrary)
  window.history.pushState(null, "", ROUTES.LIBRARY_BOOKS)

  return { appTestDatabase, dune }
}

function renderApp({ wrapper: DatabaseWrapper }: AppTestDatabase) {
  return render(
    <DatabaseWrapper>
      <I18nProvider i18n={i18n}>
        <ThemeProvider>
          <DialogProvider>
            <BrowserRouter>
              <LeaveScreenLink to={pageOutsideLibrary}>
                Leave the library
              </LeaveScreenLink>
              <div style={phoneSizedScreenStyle}>
                <Routes>
                  <Route
                    path={ROUTES.LIBRARY_ROOT}
                    element={<LibraryTopTabNavigator />}
                  >
                    <Route path="books" element={<LibraryBooksScreen />} />
                    <Route path="shelves" element={null} />
                  </Route>
                  <Route
                    path={pageOutsideLibrary}
                    element={<p>Outside the library</p>}
                  />
                </Routes>
              </div>
            </BrowserRouter>
          </DialogProvider>
        </ThemeProvider>
      </I18nProvider>
    </DatabaseWrapper>,
  )
}

async function renderLibraryWithDuneSelected() {
  const { appTestDatabase, dune } = await openLibraryWithDuneAndEmma()
  const { unmount } = renderApp(appTestDatabase)

  fireEvent.pointerDown(await screen.findByText("Dune"), {
    pointerType: "touch",
  })
  await screen.findByText("1 selected")

  return { appTestDatabase, dune, unmount }
}

describe("LibraryBooksScreen", () => {
  afterEach(cleanup)

  it("covers the library's top bar while books are selected", async () => {
    await renderLibraryWithDuneSelected()

    expect(screen.queryByRole("button", { name: "Sync library" })).toBeNull()

    fireEvent.keyDown(window, { key: "Escape" })

    await vi.waitFor(function expectTopBarShown() {
      expect(screen.getByRole("button", { name: "Sync library" })).toBeTruthy()
    })
    expect(screen.queryByText("1 selected")).toBeNull()
  })

  it("selects every book of the library when the user selects all", async () => {
    await renderLibraryWithDuneSelected()

    fireEvent.click(screen.getByRole("button", { name: "Select all" }))

    await screen.findByText("2 selected")
  })

  it("keeps the selection when the user cancels the removal of its books", async () => {
    await renderLibraryWithDuneSelected()
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }))

    await vi.waitFor(function expectDialogClosed() {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(traverseTo).not.toHaveBeenCalled()
    expect(screen.getByText("1 selected")).toBeTruthy()
  })

  it("ends the selection when the user goes back", async () => {
    await renderLibraryWithDuneSelected()

    window.history.back()

    await vi.waitFor(function expectSelectionEnded() {
      expect(screen.queryByText("1 selected")).toBeNull()
    })
    expect(window.location.pathname).toBe(ROUTES.LIBRARY_BOOKS)
  })

  it("removes the selection's history entry when the user opens another library tab", async () => {
    await renderLibraryWithDuneSelected()

    fireEvent.click(screen.getByRole("tab", { name: "Shelves" }))

    await vi.waitFor(function expectShelvesTabShown() {
      expect(window.location.pathname).toBe(ROUTES.LIBRARY_SHELVES)
    })
    window.history.back()
    await vi.waitFor(function expectPageBeforeLibraryShown() {
      expect(window.location.pathname).toBe(pageBeforeLibrary)
    })
  })

  it("ends the selection when the user leaves the library", async () => {
    await renderLibraryWithDuneSelected()

    fireEvent.click(screen.getByRole("link", { name: "Leave the library" }))
    await screen.findByText("Outside the library")
    window.history.back()

    await screen.findByRole("button", { name: "Sync library" })
    expect(screen.queryByText("1 selected")).toBeNull()
    window.history.back()
    await vi.waitFor(function expectPageBeforeLibraryShown() {
      expect(window.location.pathname).toBe(pageBeforeLibrary)
    })
  })

  it("shows the selection again when the app starts on its entry, as after a reload", async () => {
    const { appTestDatabase, unmount } = await renderLibraryWithDuneSelected()
    unmount()

    renderApp(appTestDatabase)

    await screen.findByText("1 selected")
  })

  it("goes back over the selection's entry when its books no longer exist", async () => {
    const { appTestDatabase, dune, unmount } =
      await renderLibraryWithDuneSelected()
    unmount()
    await dune.remove()

    renderApp(appTestDatabase)

    await screen.findByText("Emma")
    expect(screen.queryByText("1 selected")).toBeNull()
    window.history.back()
    await vi.waitFor(function expectPageBeforeLibraryShown() {
      expect(window.location.pathname).toBe(pageBeforeLibrary)
    })
  })
})
