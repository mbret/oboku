import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import {
  GOOGLE_DRIVE_FILE_SCOPE,
  type StoredDirectives,
  toItemIdentity,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { FormEventHandler, ReactNode } from "react"
import { NEVER, finalize, of } from "rxjs"
import {
  beforeAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { type HttpApiClientWeb, HttpClientApiContext } from "../../../http"
import { type AppToast, toastsSubject } from "../../../notifications/toasts"
import { clearGoogleAccessToken, googleAccessTokenSignal } from "../auth"

const mocks = vi.hoisted(function createLibrarySyncFormMocks() {
  return {
    getFile: vi.fn(),
    pick: vi.fn(),
    areGoogleScriptsLoaded: vi.fn(() => true),
  }
})

vi.mock("../../../config/useConfig", function mockConfig() {
  return {
    useConfig: function useConfig() {
      return { data: { MINIMUM_TOKEN_VALIDITY_MS: 60_000 } }
    },
  }
})

vi.mock("./lib/scripts", function mockGoogleScripts() {
  const scripts = {
    gsi: {},
    gapi: { client: { drive: { files: { get: mocks.getFile } } } },
  }

  return {
    areGoogleScriptsLoaded: mocks.areGoogleScriptsLoaded,
    useGoogleScripts: function useGoogleScripts() {
      return {
        getGoogleScripts: function getGoogleScripts() {
          return of(scripts)
        },
      }
    },
  }
})

vi.mock("./lib/useDrivePicker", function mockDrivePicker() {
  return {
    useDrivePicker: function useDrivePicker() {
      return { pick: mocks.pick }
    },
  }
})

vi.mock(
  "../../plugins/common/LibrarySyncFormLayout",
  function mockLibrarySyncFormLayout() {
    return {
      LibrarySyncFormLayout: function FakeLibrarySyncFormLayout({
        children,
        onSubmit,
        submitLabel,
      }: {
        children: ReactNode
        onSubmit: FormEventHandler<HTMLFormElement>
        submitLabel: string
      }) {
        return (
          <form onSubmit={onSubmit}>
            {children}
            <button type="submit">{submitLabel}</button>
          </form>
        )
      },
    }
  },
)

import { LibrarySyncForm } from "./LibrarySyncForm"

const MIME_TYPE_FOLDER = "application/vnd.google-apps.folder"

const BOOKS = {
  id: "books-id",
  name: "Books",
  mimeType: MIME_TYPE_FOLDER,
  parents: ["my-drive-id"],
}
const SCI_FI = {
  id: "sci-fi-id",
  name: "Sci-Fi",
  mimeType: MIME_TYPE_FOLDER,
  parents: [BOOKS.id],
}
const EMMA = {
  id: "emma-id",
  name: "Emma.epub",
  mimeType: "application/epub+zip",
  parents: [SCI_FI.id],
}
const COMICS = {
  id: "comics-id",
  name: "Comics",
  mimeType: MIME_TYPE_FOLDER,
  parents: ["my-drive-id"],
}

const DRIVE_FILES = new Map(
  [BOOKS, SCI_FI, EMMA, COMICS].map((file) => [file.id, file]),
)

const toNotFoundResponse = (fileId: string) => ({
  status: 404,
  result: { error: { code: 404, message: `File not found: ${fileId}.` } },
})

const toAppNotAuthorizedResponse = (fileId: string) => ({
  status: 403,
  result: {
    error: {
      code: 403,
      message: `The user has not granted the app oboku read access to the file ${fileId}.`,
      errors: [{ reason: "appNotAuthorizedToFile" }],
    },
  },
})

/** Answers as Drive does for a token that reaches `reachableFileIds`. */
const serveDrive = (
  reachableFileIds: ReadonlySet<string> = new Set(DRIVE_FILES.keys()),
) => {
  mocks.getFile.mockImplementation(async function getDriveFile({
    fileId,
  }: {
    fileId: string
  }) {
    const file = reachableFileIds.has(fileId)
      ? DRIVE_FILES.get(fileId)
      : undefined

    if (!file) throw toNotFoundResponse(fileId)

    return { result: file }
  })
}

const PICKER_ACTION = { PICKED: "picked", CANCEL: "cancel" }

const answerPicker = (fileIds: string[]) => {
  mocks.pick.mockReturnValueOnce(
    of({
      action: PICKER_ACTION.PICKED,
      docs: fileIds.map((id) => ({ id })),
    }),
  )
}

const useValidDriveToken = () => {
  googleAccessTokenSignal.update({
    access_token: "drive-token",
    expires_in: "3599",
    scope: GOOGLE_DRIVE_FILE_SCOPE,
    token_type: "Bearer",
    created_at: Date.now(),
  })
}

// The form calls no route of oboku's API while the Drive token stays valid,
// so an empty client stands in for the app's.
const httpClientApi = {} as HttpApiClientWeb

const renderForm = (
  items: ReadonlyArray<string> = [],
  directives: ReadonlyArray<StoredDirectives> = [],
) => {
  const onSubmit = vi.fn()

  const { unmount } = render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
        }
      >
        <HttpClientApiContext.Provider value={httpClientApi}>
          <LibrarySyncForm
            librarySync={{
              _id: "library-sync",
              _rev: "1-library-sync",
              rxdbMeta: { lwt: 0 },
              rx_model: "datasource",
              type: "DRIVE",
              createdAt: "2026-01-01T00:00:00.000Z",
              modifiedAt: null,
              lastSyncedAt: null,
              syncStatus: null,
              data_v2: { items },
              directives,
            }}
            onSubmit={onSubmit}
            submitLabel="Save"
          />
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )
  const toSaved = () => onSubmit.mock.lastCall?.[0]

  return { onSubmit, toSaved, unmount }
}

const findTreeViewItem = async (name: RegExp) => {
  const [item] = await screen.findAllByRole("treeitem", { name })

  if (!item) throw new Error(`${name} is not in the tree view`)

  return item
}

const ownChipsOf = (treeItem: HTMLElement) =>
  within(treeItem)
    .queryAllByText(/^(Shelf|Not a shelf|Ignored)$/)
    .filter((chip) => chip.closest('[role="treeitem"]') === treeItem)
    .map((chip) => chip.textContent)

const chooseShelf = async (
  itemName: string,
  choice: "Default" | "Shelf" | "Not a shelf",
) => {
  fireEvent.click(
    screen.getByRole("button", { name: `Directives of ${itemName}` }),
  )
  const dialog = await screen.findByRole("dialog", {
    name: `Directives of ${itemName}`,
  })

  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Shelf" }))
  fireEvent.click(await screen.findByRole("option", { name: choice }))
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }))
}

const save = async (onSubmit: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole("button", { name: "Save" }))

  await waitFor(function expectSubmitted() {
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
}

const storedFor = (
  file: { id: string },
  directives: string[],
): StoredDirectives => {
  const target = toItemIdentity("DRIVE", { fileId: file.id })

  if (!target) throw new Error("The file has no identity")

  return { target, directives }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("LibrarySyncForm (Google Drive)", () => {
  beforeEach(() => {
    vi.stubGlobal("google", { picker: { Action: PICKER_ACTION } })
    useValidDriveToken()
    serveDrive()
  })

  afterEach(() => {
    cleanup()
    clearGoogleAccessToken()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it("connects on its own while the Drive token in use stays valid, and puts each pick inside the picked folder that holds it", async () => {
    renderForm([EMMA.id, BOOKS.id, SCI_FI.id])

    const booksItem = await findTreeViewItem(/^Books/)
    const sciFiItem = await within(booksItem).findByRole("treeitem", {
      name: /^Sci-Fi/,
    })

    expect(
      within(sciFiItem).getByRole("treeitem", { name: /^Emma\.epub/ }),
    ).toBeTruthy()
    expect(screen.getAllByRole("treeitem")).toHaveLength(3)
  })

  it("waits for Connect while the Drive token in use is not valid", async () => {
    clearGoogleAccessToken()
    renderForm([BOOKS.id])

    expect(await screen.findByRole("button", { name: "Connect" })).toBeTruthy()
    expect(mocks.getFile).not.toHaveBeenCalled()
  })

  it("adds the folders and files picked in the Google Picker, and saves them", async () => {
    answerPicker([COMICS.id, BOOKS.id])
    const { onSubmit, toSaved } = renderForm([BOOKS.id])

    await findTreeViewItem(/^Books/)
    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )

    expect(await findTreeViewItem(/^Comics/)).toBeTruthy()
    expect(mocks.pick).toHaveBeenCalledWith({
      select: "folder",
      multiSelect: true,
    })

    await save(onSubmit)

    expect(toSaved()).toEqual(
      expect.objectContaining({
        data_v2: { items: [BOOKS.id, COMICS.id] },
        directives: [],
      }),
    )
  })

  it("stores a directive under the identity that the API's Google Drive plugin gives the item", async () => {
    const { onSubmit, toSaved } = renderForm([BOOKS.id, SCI_FI.id])

    await findTreeViewItem(/^Sci-Fi/)
    await chooseShelf("Sci-Fi", "Shelf")
    await save(onSubmit)

    expect(toSaved()?.directives).toEqual([storedFor(SCI_FI, ["shelf"])])
  })

  it("shows the stored directives on their items", async () => {
    renderForm([BOOKS.id, SCI_FI.id], [storedFor(BOOKS, ["not-shelf"])])

    const booksItem = await findTreeViewItem(/^Books/)

    expect(ownChipsOf(booksItem)).toEqual(["Not a shelf"])
    expect(ownChipsOf(await findTreeViewItem(/^Sci-Fi/))).toEqual(["Shelf"])
  })

  it("keeps the folders the user closed when a directive changes", async () => {
    renderForm([BOOKS.id, SCI_FI.id, EMMA.id])

    const sciFiItem = await findTreeViewItem(/^Sci-Fi/)
    fireEvent.click(within(sciFiItem).getByText("Sci-Fi"))
    await waitFor(function expectSciFiClosed() {
      expect(sciFiItem.getAttribute("aria-expanded")).toBe("false")
    })
    await chooseShelf("Books", "Not a shelf")

    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual([
      "Not a shelf",
    ])
    expect(
      (await findTreeViewItem(/^Sci-Fi/)).getAttribute("aria-expanded"),
    ).toBe("false")
  })

  it("shows a pick that Drive does not give oboku, and reads it again once the user picks it again", async () => {
    serveDrive(new Set([BOOKS.id]))
    renderForm([BOOKS.id, COMICS.id])

    expect(await findTreeViewItem(/^Not found: comics-id/)).toBeTruthy()

    mocks.pick.mockImplementationOnce(function pickAgain() {
      serveDrive()

      return of({ action: PICKER_ACTION.PICKED, docs: [{ id: COMICS.id }] })
    })
    fireEvent.click(screen.getByRole("button", { name: "Grant" }))

    expect(await findTreeViewItem(/^Comics/)).toBeTruthy()
    expect(mocks.pick).toHaveBeenCalledWith({ fileIds: [COMICS.id] })
  })

  it("shows as not found a pick that Drive answers with appNotAuthorizedToFile", async () => {
    mocks.getFile.mockImplementation(async function getDriveFile({
      fileId,
    }: {
      fileId: string
    }) {
      if (fileId === COMICS.id) throw toAppNotAuthorizedResponse(fileId)

      return { result: DRIVE_FILES.get(fileId) }
    })
    renderForm([BOOKS.id, COMICS.id])

    expect(await findTreeViewItem(/^Not found: comics-id/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Grant" })).toBeTruthy()
  })

  it("reads a pick again when Drive limits the rate", async () => {
    mocks.getFile.mockRejectedValueOnce({
      status: 403,
      result: {
        error: {
          code: 403,
          message: "User rate limit exceeded.",
          errors: [{ reason: "userRateLimitExceeded" }],
        },
      },
    })
    renderForm([BOOKS.id])

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(mocks.getFile).toHaveBeenCalledTimes(2)
  })

  it("shows the message of Drive when it still cannot read a pick after 3 more reads", async () => {
    mocks.getFile.mockRejectedValue({
      status: 500,
      result: { error: { code: 500, message: "Backend Error" } },
    })
    renderForm([BOOKS.id])

    expect(await screen.findByText("Backend Error")).toBeTruthy()
    expect(mocks.getFile).toHaveBeenCalledTimes(4)
  })

  it("keeps the picks and shows no error when the user cancels the Google Picker", async () => {
    const onToast = vi.fn<(toast: AppToast) => void>()
    const subscription = toastsSubject.subscribe(onToast)
    mocks.pick.mockReturnValueOnce(of({ action: PICKER_ACTION.CANCEL }))
    const { onSubmit, toSaved } = renderForm([BOOKS.id])

    await findTreeViewItem(/^Books/)
    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    await waitFor(function expectPickerAnswered() {
      expect(mocks.pick).toHaveBeenCalled()
      expect(
        screen
          .getByRole("button", { name: "Pick folders and files" })
          .hasAttribute("disabled"),
      ).toBe(false)
    })
    await save(onSubmit)
    subscription.unsubscribe()

    expect(onToast).not.toHaveBeenCalled()
    expect(toSaved()?.data_v2).toEqual({ items: [BOOKS.id] })
  })

  it("closes the Google Picker when the form closes", async () => {
    const onPickerClosed = vi.fn()
    mocks.pick.mockReturnValueOnce(NEVER.pipe(finalize(onPickerClosed)))
    const { unmount } = renderForm([BOOKS.id])

    await findTreeViewItem(/^Books/)
    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    await waitFor(function expectPickerOpened() {
      expect(mocks.pick).toHaveBeenCalled()
    })
    unmount()

    expect(onPickerClosed).toHaveBeenCalled()
  })
})
