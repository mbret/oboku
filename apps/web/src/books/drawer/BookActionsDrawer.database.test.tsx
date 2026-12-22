import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults } from "@oboku/shared"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Link, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpClientApiProvider } from "../../http/HttpClientApiProvider"
import { activateLocale } from "../../i18n/activateLocale"
import { ROUTES } from "../../navigation/routes"
import { getReaderIncognitoRoute } from "../../reader/mode"
import { openAppTestDatabase } from "../../rxdb/appDatabase.fixture"
import { dexieDb } from "../../rxdb/dexie"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { useHistoryOverlay } from "../../navigation/historyOverlays"
import {
  BookActionsDrawer,
  bookActionsDrawerOverlay,
} from "./BookActionsDrawer"
import { NavigationRouter } from "@oboku/react-router-navigation"

// A relative cover address reaches the Vite server, whose HTML fallback makes
// Vite optimize the app's dependencies and reload the tests that are running.
vi.mock("../../config/useConfig", function mockConfig() {
  return { useConfig: () => ({ data: { API_URL: "https://api.oboku.test" } }) }
})

const pageBeforeLibrary = "/start"

function OpenBookActionsButton({ bookId }: { bookId: string }) {
  const { open: openBookActionsDrawer } = useHistoryOverlay(
    bookActionsDrawerOverlay,
  )

  return (
    <button
      type="button"
      onClick={function openDrawer() {
        openBookActionsDrawer({ bookId })
      }}
    >
      Open the book's actions
    </button>
  )
}

async function renderLibraryWithDune() {
  await activateLocale("en")
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  const dune = await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Dune" }],
  })
  window.history.replaceState(null, "", pageBeforeLibrary)

  render(
    <DatabaseWrapper>
      <HttpClientApiProvider>
        <I18nProvider i18n={i18n}>
          <ThemeProvider>
            <NavigationRouter>
              <Routes>
                <Route
                  path={pageBeforeLibrary}
                  element={
                    <Link to={ROUTES.LIBRARY_BOOKS}>Open the library</Link>
                  }
                />
                <Route
                  path={ROUTES.LIBRARY_BOOKS}
                  element={<OpenBookActionsButton bookId={dune._id} />}
                />
                <Route
                  path={ROUTES.BOOK_DETAILS}
                  element={<p>Book details</p>}
                />
                <Route path={ROUTES.READER} element={<p>Reader</p>} />
              </Routes>
              <BookActionsDrawer />
            </NavigationRouter>
          </ThemeProvider>
        </I18nProvider>
      </HttpClientApiProvider>
    </DatabaseWrapper>,
  )

  fireEvent.click(screen.getByRole("link", { name: "Open the library" }))
  fireEvent.click(
    await screen.findByRole("button", { name: "Open the book's actions" }),
  )
  await screen.findByText("Go to details")

  return { dune }
}

async function expectDrawerClosed() {
  await vi.waitFor(function expectNoDrawer() {
    expect(screen.queryByRole("presentation")).toBeNull()
  })
}

async function expectPathname(pathname: string) {
  await vi.waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

describe("BookActionsDrawer", () => {
  afterEach(async function closeDrawerAndClearDownloads() {
    cleanup()
    await dexieDb.downloads.clear()
  })

  it("closes before it opens the book's details", async () => {
    await renderLibraryWithDune()

    fireEvent.click(screen.getByText("Go to details"))

    await screen.findByText("Book details")
    await expectDrawerClosed()
    window.history.back()
    await expectPathname(ROUTES.LIBRARY_BOOKS)
    await expectDrawerClosed()
    window.history.back()
    await expectPathname(pageBeforeLibrary)
  })

  it("offers to open the book incognito once it is downloaded", async () => {
    const { dune } = await renderLibraryWithDune()

    expect(screen.queryByText("Open incognito")).toBeNull()

    await dexieDb.downloads.put({
      id: dune._id,
      data: new Blob(["book"]),
      filename: "dune.epub",
    })
    fireEvent.click(await screen.findByText("Open incognito"))

    await screen.findByText("Reader")
    await expectDrawerClosed()
    expect(window.location.pathname + window.location.search).toBe(
      getReaderIncognitoRoute(dune._id),
    )
  })

  it("closes itself when its book is removed", async () => {
    const { dune } = await renderLibraryWithDune()

    await dune.remove()

    await expectDrawerClosed()
    expect(window.location.pathname).toBe(ROUTES.LIBRARY_BOOKS)
    window.history.back()
    await expectPathname(pageBeforeLibrary)
  })
})
