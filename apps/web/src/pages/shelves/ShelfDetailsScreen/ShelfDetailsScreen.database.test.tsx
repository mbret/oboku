import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { createBookDefaults, ReadingStateState } from "@oboku/shared"
import type { CSSProperties } from "react"
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { generatePath, Link, Route, Routes } from "react-router"
import { SIGNAL_RESET } from "reactjrx"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { DialogProvider } from "../../../common/dialogs/DialogProvider"
import { HttpClientApiProvider } from "../../../http/HttpClientApiProvider"
import { activateLocale } from "../../../i18n/activateLocale"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { ROUTES } from "../../../navigation/routes"
import { openAppTestDatabase } from "../../../rxdb/appDatabase.fixture"
import { dexieDb } from "../../../rxdb/dexie"
import { ShelfActionsDrawer } from "../../../shelves/ShelfActionsDrawer/ShelfActionsDrawer"
import { ThemeProvider } from "../../../theme/ThemeProvider"
import { ShelfDetailsScreen } from "./ShelfDetailsScreen"
import { shelfDetailsScreenListControlsStateSignal } from "./states"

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

const WAIT_ON_A_LOADED_RUNNER_MS = 5_000

configure({ asyncUtilTimeout: WAIT_ON_A_LOADED_RUNNER_MS })

const pageBeforeShelf = "/start"

type AppTestDatabase = Awaited<ReturnType<typeof openAppTestDatabase>>

async function openShelfWithDuneAndEmma() {
  await activateLocale("en")
  const appTestDatabase = await openAppTestDatabase()
  const { database } = appTestDatabase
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

  window.history.replaceState(null, "", pageBeforeShelf)

  return { appTestDatabase, database, dune, emma, ulysses, shelf }
}

function renderApp(
  { wrapper: DatabaseWrapper }: AppTestDatabase,
  shelfPath: string,
) {
  return render(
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
}

async function renderShelfWithDuneAndEmma() {
  const openedShelf = await openShelfWithDuneAndEmma()
  const shelfPath = generatePath(ROUTES.SHELF_DETAILS, {
    id: openedShelf.shelf._id,
  })
  const { unmount } = renderApp(openedShelf.appTestDatabase, shelfPath)

  fireEvent.click(screen.getByRole("link", { name: "Open the shelf" }))
  await screen.findByText("Dune")
  await screen.findByText("Emma")

  return { ...openedShelf, shelfPath, unmount }
}

async function renderShelfWithDuneSelected() {
  const renderedShelf = await renderShelfWithDuneAndEmma()

  fireEvent.pointerDown(screen.getByText("Dune"), { pointerType: "touch" })
  await screen.findByText("1 selected")

  return renderedShelf
}

async function openShelfActions() {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }))
  await screen.findByText("Rename")
}

async function storeDownload(bookId: string) {
  await dexieDb.downloads.put({
    id: bookId,
    data: new Blob(["book"]),
    filename: `${bookId}.epub`,
  })
}

async function filterByDownloadState(downloadStateLabel: string) {
  fireEvent.click(screen.getByText("Download state"))
  const dialog = await screen.findByRole("dialog", { name: "Download state" })

  fireEvent.click(
    within(dialog).getByRole("radio", { name: downloadStateLabel }),
  )

  await vi.waitFor(function expectDialogClosed() {
    expect(screen.queryByRole("dialog", { name: "Download state" })).toBeNull()
  })
}

async function expectPathname(pathname: string) {
  await vi.waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

describe("ShelfDetailsScreen", () => {
  afterEach(cleanup)

  afterEach(async function clearDownloadsAndShelfFilters() {
    shelfDetailsScreenListControlsStateSignal.update(SIGNAL_RESET)
    await dexieDb.downloads.clear()
  })

  it("marks the books the user selects on the shelf as read", async () => {
    const { database, dune, emma } = await renderShelfWithDuneSelected()

    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }))

    await vi.waitFor(async function expectOnlyDuneRead() {
      const duneState = await database.book.findOne(dune._id).exec()
      const emmaState = await database.book.findOne(emma._id).exec()

      expect(duneState?.readingStateCurrentState).toBe(
        ReadingStateState.Finished,
      )
      expect(emmaState?.readingStateCurrentState).toBe(
        ReadingStateState.NotStarted,
      )
    })
    await vi.waitFor(function expectSelectionCleared() {
      expect(screen.queryByText("1 selected")).toBeNull()
    })
  })

  it("takes the selected books off the shelf and keeps them in the library", async () => {
    const { database, dune, shelf } = await renderShelfWithDuneSelected()
    await dune.incrementalUpdate({ $set: { collections: [shelf._id] } })

    fireEvent.click(screen.getByRole("button", { name: "Remove from shelf" }))

    await vi.waitFor(async function expectDuneOffTheShelf() {
      const shelfState = await database.obokucollection
        .findOne(shelf._id)
        .exec()
      const duneState = await database.book.findOne(dune._id).exec()

      expect(shelfState?.books).not.toContain(dune._id)
      expect(duneState?.collections).not.toContain(shelf._id)
    })
    await vi.waitFor(function expectDuneLeftTheList() {
      expect(screen.queryByText("Dune")).toBeNull()
    })
    expect(screen.queryByText("1 selected")).toBeNull()
    expect(await database.book.findOne(dune._id).exec()).not.toBeNull()
  })

  it("selects every book on the shelf when the user selects all", async () => {
    await renderShelfWithDuneSelected()
    const selectAllButton = screen.getByRole("button", { name: "Select all" })

    fireEvent.click(selectAllButton)

    await screen.findByText("2 selected")
    expect(selectAllButton.hasAttribute("disabled")).toBe(true)
  })

  it("names an action in a tooltip when the pointer rests on its button", async () => {
    await renderShelfWithDuneSelected()

    await userEvent.hover(screen.getByRole("button", { name: "Mark as read" }))

    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Mark as read",
    )
  })

  it("lists only the books of the shelf, and a book that joins it", async () => {
    const { ulysses, shelf } = await renderShelfWithDuneAndEmma()

    expect(screen.queryByText("Ulysses")).toBeNull()

    await shelf.incrementalUpdate({ $push: { books: ulysses._id } })

    await screen.findByText("Ulysses")
  })

  it("lists the books of the shelf that match the download state the user picks", async () => {
    const { dune } = await renderShelfWithDuneAndEmma()
    await storeDownload(dune._id)

    fireEvent.click(screen.getByRole("button", { name: "Show filters" }))
    await filterByDownloadState("Not downloaded")

    await vi.waitFor(function expectDuneHidden() {
      expect(screen.queryByText("Dune")).toBeNull()
    })
    expect(screen.getByText("Emma")).toBeTruthy()

    await filterByDownloadState("Downloaded")

    await screen.findByText("Dune")
    await vi.waitFor(function expectEmmaHidden() {
      expect(screen.queryByText("Emma")).toBeNull()
    })

    window.history.back()

    await screen.findByRole("button", { name: "Show filters, 1 applied" })
  })

  it("lists every book of the shelf again when the user picks any download state", async () => {
    const { dune } = await renderShelfWithDuneAndEmma()
    await storeDownload(dune._id)

    fireEvent.click(screen.getByRole("button", { name: "Show filters" }))
    await filterByDownloadState("Downloaded")
    await vi.waitFor(function expectEmmaHidden() {
      expect(screen.queryByText("Emma")).toBeNull()
    })

    await filterByDownloadState("Any")

    await screen.findByText("Emma")
    expect(screen.getByText("Dune")).toBeTruthy()
  })

  it("offers to clear the filters when they hide every book of the shelf", async () => {
    await renderShelfWithDuneAndEmma()

    fireEvent.click(screen.getByRole("button", { name: "Show filters" }))
    await filterByDownloadState("Downloaded")
    window.history.back()

    fireEvent.click(
      await screen.findByRole("button", { name: "Clear filters" }),
    )

    await screen.findByText("Dune")
    expect(screen.getByText("Emma")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Show filters" })).toBeTruthy()
  })

  it("keeps the list and the selection when another book leaves the shelf", async () => {
    const { emma, shelf } = await renderShelfWithDuneSelected()
    const duneTitle = screen.getByText("Dune")

    await shelf.incrementalUpdate({ $pullAll: { books: [emma._id] } })

    await vi.waitFor(function expectEmmaGone() {
      expect(screen.queryByText("Emma")).toBeNull()
    })
    expect(duneTitle.isConnected).toBe(true)
    expect(screen.getByText("1 selected")).toBeTruthy()
  })

  it("ends the selection when the selected book leaves the shelf", async () => {
    const { dune, shelf } = await renderShelfWithDuneSelected()

    await shelf.incrementalUpdate({ $pullAll: { books: [dune._id] } })

    await vi.waitFor(function expectSelectionEnded() {
      expect(screen.queryByText("1 selected")).toBeNull()
    })
    window.history.back()
    await expectPathname(pageBeforeShelf)
  })

  it("covers the shelf's top bar until the user presses Escape", async () => {
    await renderShelfWithDuneSelected()

    expect(screen.queryByRole("button", { name: "Back" })).toBeNull()

    fireEvent.keyDown(window, { key: "Escape" })

    await vi.waitFor(function expectTopBarShown() {
      expect(screen.getByRole("button", { name: "Back" })).toBeTruthy()
    })
    expect(screen.queryByText("1 selected")).toBeNull()
  })

  it("ends the selection when the user goes back", async () => {
    const { shelfPath } = await renderShelfWithDuneSelected()

    window.history.back()

    await vi.waitFor(function expectSelectionEnded() {
      expect(screen.queryByText("1 selected")).toBeNull()
    })
    expect(window.location.pathname).toBe(shelfPath)
    expect(screen.getByText("Dune")).toBeTruthy()
  })

  it("removes the selection's history entry when the user opens the Details tab", async () => {
    await renderShelfWithDuneSelected()

    fireEvent.click(screen.getByRole("tab", { name: "Details" }))

    await vi.waitFor(function expectSelectionEnded() {
      expect(screen.queryByText("1 selected")).toBeNull()
    })
    expect(
      screen
        .getByRole("tab", { name: "Details" })
        .getAttribute("aria-selected"),
    ).toBe("true")
    window.history.back()
    await expectPathname(pageBeforeShelf)
  })

  it("shows the selection again when the app starts on its entry, as after a reload", async () => {
    const { appTestDatabase, shelfPath, unmount } =
      await renderShelfWithDuneSelected()
    unmount()

    renderApp(appTestDatabase, shelfPath)

    await screen.findByText("1 selected")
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
