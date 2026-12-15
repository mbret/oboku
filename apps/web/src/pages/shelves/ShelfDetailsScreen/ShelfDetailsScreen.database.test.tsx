import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults } from "@oboku/shared"
import type { CSSProperties } from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { generatePath, Link, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DialogProvider } from "../../../common/dialogs/DialogProvider"
import { HttpClientApiProvider } from "../../../http/HttpClientApiProvider"
import { activateLocale } from "../../../i18n/activateLocale"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { ROUTES } from "../../../navigation/routes"
import { openAppTestDatabase } from "../../../rxdb/appDatabase.fixture"
import { ShelfActionsDrawer } from "../../../shelves/ShelfActionsDrawer/ShelfActionsDrawer"
import { ThemeProvider } from "../../../theme/ThemeProvider"
import { ShelfDetailsScreen } from "./ShelfDetailsScreen"

// A relative cover address reaches the Vite server, whose HTML fallback makes
// Vite optimize the app's dependencies and reload the tests that are running.
vi.mock("../../../config/useConfig", function mockConfig() {
  return { useConfig: () => ({ data: { API_URL: "https://api.oboku.test" } }) }
})

const phoneSizedScreenStyle = {
  display: "flex",
  flexDirection: "column",
  height: 800,
} satisfies CSSProperties

const pageBeforeShelf = "/start"

async function renderShelfWithDuneAndEmma() {
  await activateLocale("en")
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  const dune = await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Dune" }],
  })
  const emma = await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Emma" }],
  })
  const ulysses = await database.book.post({
    ...createBookDefaults(),
    metadata: [{ type: "link", title: "Ulysses" }],
  })
  const shelf = await database.obokucollection.post({
    books: [dune._id, emma._id],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })

  const shelfPath = generatePath(ROUTES.SHELF_DETAILS, { id: shelf._id })
  window.history.replaceState(null, "", pageBeforeShelf)

  render(
    <DatabaseWrapper>
      <HttpClientApiProvider>
        <I18nProvider i18n={i18n}>
          <ThemeProvider>
            <DialogProvider>
              <NavigationRouter>
                <div style={phoneSizedScreenStyle}>
                  <Routes>
                    <Route
                      path={pageBeforeShelf}
                      element={<Link to={shelfPath}>Open the shelf</Link>}
                    />
                    <Route
                      path={ROUTES.SHELF_DETAILS}
                      element={<ShelfDetailsScreen />}
                    />
                  </Routes>
                </div>
                <ShelfActionsDrawer />
              </NavigationRouter>
            </DialogProvider>
          </ThemeProvider>
        </I18nProvider>
      </HttpClientApiProvider>
    </DatabaseWrapper>,
  )

  fireEvent.click(screen.getByRole("link", { name: "Open the shelf" }))
  await screen.findByText("Dune")
  await screen.findByText("Emma")

  return { emma, ulysses, shelf }
}

async function openShelfActions() {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }))
  await screen.findByText("Rename")
}

async function expectPathname(pathname: string) {
  await vi.waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

describe("ShelfDetailsScreen", () => {
  afterEach(cleanup)

  it("lists only the books of the shelf, and a book that joins it", async () => {
    const { ulysses, shelf } = await renderShelfWithDuneAndEmma()

    expect(screen.queryByText("Ulysses")).toBeNull()

    await shelf.incrementalUpdate({ $push: { books: ulysses._id } })

    await screen.findByText("Ulysses")
  })

  it("keeps the list when another book leaves the shelf", async () => {
    const { emma, shelf } = await renderShelfWithDuneAndEmma()
    const duneTitle = screen.getByText("Dune")

    await shelf.incrementalUpdate({ $pullAll: { books: [emma._id] } })

    await vi.waitFor(function expectEmmaGone() {
      expect(screen.queryByText("Emma")).toBeNull()
    })
    expect(duneTitle.isConnected).toBe(true)
  })

  it("shows the shelf's actions again when the user goes back from renaming it", async () => {
    await renderShelfWithDuneAndEmma()
    await openShelfActions()

    fireEvent.click(screen.getByText("Rename"))
    await screen.findByRole("textbox", { name: "Name" })
    await vi.waitFor(function expectActionsHidden() {
      expect(screen.queryByText("Rename")).toBeNull()
    })
    window.history.back()

    await screen.findByText("Rename")
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull()
  })

  it("goes back to the page before the shelf when the user removes it", async () => {
    await renderShelfWithDuneAndEmma()
    await openShelfActions()

    fireEvent.click(screen.getByText("Remove"))
    const removalDialog = await screen.findByRole("dialog", { name: /^Remove/ })
    fireEvent.click(
      within(removalDialog).getByRole("button", { name: "Remove" }),
    )

    await expectPathname(pageBeforeShelf)
    await vi.waitFor(function expectActionsClosed() {
      expect(screen.queryByText("Rename")).toBeNull()
    })
  })
})
