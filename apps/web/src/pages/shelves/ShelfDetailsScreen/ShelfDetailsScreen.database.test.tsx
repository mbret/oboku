import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults } from "@oboku/shared"
import type { CSSProperties } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { generatePath, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../../i18n/activateLocale"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { ModalHistoryProvider } from "../../../navigation/modalHistory"
import { ROUTES } from "../../../navigation/routes"
import { openAppTestDatabase } from "../../../rxdb/appDatabase.fixture"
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

  window.history.replaceState(
    null,
    "",
    generatePath(ROUTES.SHELF_DETAILS, { id: shelf._id }),
  )

  render(
    <DatabaseWrapper>
      <I18nProvider i18n={i18n}>
        <ThemeProvider>
          <NavigationRouter>
            <ModalHistoryProvider>
              <div style={phoneSizedScreenStyle}>
                <Routes>
                  <Route
                    path={ROUTES.SHELF_DETAILS}
                    element={<ShelfDetailsScreen />}
                  />
                </Routes>
              </div>
            </ModalHistoryProvider>
          </NavigationRouter>
        </ThemeProvider>
      </I18nProvider>
    </DatabaseWrapper>,
  )

  await screen.findByText("Dune")
  await screen.findByText("Emma")

  return { emma, ulysses, shelf }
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
})
