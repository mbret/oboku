import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults } from "@oboku/shared"
import type { CSSProperties } from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { BrowserRouter, type Location, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../i18n/activateLocale"
import { ModalHistoryProvider } from "../../navigation/modalHistory"
import { RouterLocationObserver } from "../../navigation/RouterLocationObserver.fixture"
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

const pageBeforeLibrary = "/start"

async function renderLibraryWithDuneSelected() {
  await activateLocale("en")
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Dune" }],
  })
  await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Emma" }],
  })
  const onRouterLocationChange = vi.fn<(location: Location) => void>()

  window.history.replaceState(null, "", pageBeforeLibrary)
  window.history.pushState(null, "", ROUTES.LIBRARY_BOOKS)

  render(
    <DatabaseWrapper>
      <I18nProvider i18n={i18n}>
        <ThemeProvider>
          <BrowserRouter>
            <ModalHistoryProvider>
              <RouterLocationObserver onChange={onRouterLocationChange} />
              <div style={phoneSizedScreenStyle}>
                <Routes>
                  <Route
                    path={ROUTES.LIBRARY_ROOT}
                    element={<LibraryTopTabNavigator />}
                  >
                    <Route path="books" element={<LibraryBooksScreen />} />
                    <Route path="shelves" element={null} />
                  </Route>
                </Routes>
              </div>
            </ModalHistoryProvider>
          </BrowserRouter>
        </ThemeProvider>
      </I18nProvider>
    </DatabaseWrapper>,
  )

  fireEvent.pointerDown(await screen.findByText("Dune"), {
    pointerType: "touch",
  })
  await screen.findByText("1 selected")

  return { onRouterLocationChange }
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

  it("removes the selection's history entry when the user opens another library tab", async () => {
    const { onRouterLocationChange } = await renderLibraryWithDuneSelected()
    await vi.waitFor(function expectSelectionHistoryEntryShown() {
      expect(onRouterLocationChange).toHaveBeenCalledTimes(2)
    })

    fireEvent.click(screen.getByRole("tab", { name: "Shelves" }))

    await vi.waitFor(function expectShelvesTabShown() {
      expect(window.location.pathname).toBe(ROUTES.LIBRARY_SHELVES)
    })
    window.history.back()
    await vi.waitFor(function expectPageBeforeLibraryShown() {
      expect(window.location.pathname).toBe(pageBeforeLibrary)
    })
  })
})
