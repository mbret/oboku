import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, renderHook, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { userEvent } from "vitest/browser"
import { DialogProvider } from "../common/dialogs/DialogProvider"
import { activateLocale } from "../i18n/activateLocale"
import { CancelError } from "../errors/errors.shared"
import { dialogSignal } from "../common/dialogs/state"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useRemoveShelfHandler } from "./useRemoveShelfHandler"

vi.mock("../config/useConfig", function mockConfig() {
  return {
    useConfig: function useNoConfig() {
      return { data: undefined }
    },
  }
})

const openDatabaseWithCoveredShelf = async () => {
  const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
  const librarySync = await database.datasource.post({
    type: "webdav",
    data_v2: { connectorId: "home" },
    tags: [],
    lastSyncedAt: null,
    syncStatus: null,
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  const shelf = await database.obokucollection.post({
    linkType: "webdav",
    linkData: { connectorId: "home", filePath: "/Comics" },
    librarySyncIds: [librarySync._id],
    metadata: [{ type: "user", title: "Comics" }],
    books: [],
    createdAt: new Date().toISOString(),
    modifiedAt: null,
  })
  const onSuccess = vi.fn()
  const { result, unmount } = renderHook(
    function renderRemoveShelfHandler() {
      return useRemoveShelfHandler({ onSuccess })
    },
    {
      wrapper: function DatabaseDialogWrapper({
        children,
      }: {
        children: ReactNode
      }) {
        return (
          <DatabaseWrapper>
            <I18nProvider i18n={i18n}>
              <DialogProvider>{children}</DialogProvider>
            </I18nProvider>
          </DatabaseWrapper>
        )
      },
    },
  )
  onTestFinished(unmount)

  return {
    database,
    librarySync,
    shelf,
    onSuccess,
    removeShelf: result.current.mutateAsync,
  }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("useRemoveShelfHandler", () => {
  afterEach(function closeDialogs() {
    cleanup()
    dialogSignal.update([])
  })

  it("removes the shelf and stores the not-shelf directive for its item once the user confirms with the box ticked", async () => {
    const { database, librarySync, shelf, onSuccess, removeShelf } =
      await openDatabaseWithCoveredShelf()

    const removal = removeShelf({ _id: shelf._id })
    await userEvent.click(
      await screen.findByRole("checkbox", {
        name: "Don't let library syncs add it back",
      }),
    )
    await userEvent.click(screen.getByRole("button", { name: "Remove" }))
    await removal

    const storedLibrarySync = await database.datasource
      .findOne(librarySync._id)
      .exec()

    expect(storedLibrarySync?.directives).toEqual([
      {
        target: { connectorId: "home", filePath: "/Comics" },
        directives: ["not-shelf"],
      },
    ])
    expect(await database.obokucollection.findOne(shelf._id).exec()).toBeNull()
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith(shelf._id)
  })

  it("keeps the shelf when the user cancels", async () => {
    const { database, librarySync, shelf, onSuccess, removeShelf } =
      await openDatabaseWithCoveredShelf()

    const cancelledRemoval = expect(
      removeShelf({ _id: shelf._id }),
    ).rejects.toThrow(CancelError)
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }))

    await cancelledRemoval
    expect(
      await database.obokucollection.findOne(shelf._id).exec(),
    ).not.toBeNull()
    expect(
      (await database.datasource.findOne(librarySync._id).exec())?.directives,
    ).toBeUndefined()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})
