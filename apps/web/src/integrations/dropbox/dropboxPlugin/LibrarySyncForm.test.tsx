import { type StoredDirectives, toItemIdentity } from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { DropboxAuth } from "dropbox"
import type { FormEventHandler, ReactNode } from "react"
import { SIGNAL_RESET } from "reactjrx"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { dropboxAuthSignal } from "./lib/auth"

const mocks = vi.hoisted(function createLibrarySyncFormMocks() {
  return { requestPopup: vi.fn<() => Promise<boolean>>() }
})

vi.mock("../../plugins/useRequestPopupDialog", function mockPopupDialog() {
  return {
    useRequestPopupDialog: function useRequestPopupDialog() {
      return mocks.requestPopup
    },
  }
})

vi.mock("../../../config/useConfig", function mockConfig() {
  return {
    useConfig: function useConfig() {
      return { data: { DROPBOX_CLIENT_ID: "dropbox-client-id" } }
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

const file = (id: string, pathDisplay: string) => ({
  ".tag": "file",
  id,
  name: pathDisplay.slice(pathDisplay.lastIndexOf("/") + 1),
  path_lower: pathDisplay.toLowerCase(),
  path_display: pathDisplay,
})

const folder = (id: string, pathDisplay: string) => ({
  ...file(id, pathDisplay),
  ".tag": "folder",
})

const BOOKS = folder("id:books", "/Books")
const SCI_FI = folder("id:sci-fi", "/Books/Sci-Fi")
const DUNE = file("id:dune", "/Books/Dune.epub")
const COMICS = folder("id:comics", "/Comics")
const NOTES = file("id:notes", "/notes.docx")

const ITEMS_BY_ID = new Map(
  [BOOKS, SCI_FI, DUNE, COMICS, NOTES].map((item) => [item.id, item]),
)

/** The pages of each folder, by the path that `files/list_folder` takes. */
const PAGES_BY_FOLDER: Record<string, unknown[][]> = {
  "": [[BOOKS], [COMICS, NOTES, { ".tag": "deleted", name: "Old" }]],
  [BOOKS.id]: [[DUNE, SCI_FI]],
}

const answerJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

const answerDropboxError = (status: number, errorSummary: string) =>
  answerJson({ error_summary: errorSummary, error: {} }, status)

const toPageAnswer = (folderPath: string, pageIndex: number) => {
  const pages = PAGES_BY_FOLDER[folderPath] ?? [[]]

  return answerJson({
    entries: pages[pageIndex],
    cursor: JSON.stringify({ folderPath, pageIndex: pageIndex + 1 }),
    has_more: pageIndex < pages.length - 1,
  })
}

const toEndpoint = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : String(input)).pathname

const answerMetadata = (fileId: string) => {
  const item = ITEMS_BY_ID.get(fileId)

  return item ? answerJson(item) : answerDropboxError(409, "path/not_found/..")
}

const dropboxFetch = vi.fn<typeof fetch>()

/**
 * Answers as the user's Dropbox with `PAGES_BY_FOLDER`. `answerMetadataOf`
 * can answer `files/get_metadata` in place of it.
 */
const serveDropbox = (
  answerMetadataOf: (fileId: string) => Response | undefined = () => undefined,
) => {
  dropboxFetch.mockImplementation(async function answerAsDropbox(input, init) {
    const endpoint = toEndpoint(input)
    const arg = JSON.parse(String(init?.body))

    if (endpoint === "/2/files/get_metadata") {
      return answerMetadataOf(arg.path) ?? answerMetadata(arg.path)
    }

    if (endpoint === "/2/files/list_folder") return toPageAnswer(arg.path, 0)

    if (endpoint === "/2/files/list_folder/continue") {
      const { folderPath, pageIndex } = JSON.parse(arg.cursor)

      return toPageAnswer(folderPath, pageIndex)
    }

    throw new Error(`No fake answer for ${endpoint}`)
  })
}

const requestedMetadataPaths = () =>
  dropboxFetch.mock.calls.flatMap(function toMetadataPath([input, init]) {
    return toEndpoint(input) === "/2/files/get_metadata"
      ? [JSON.parse(String(init?.body)).path]
      : []
  })

const useValidDropboxToken = () => {
  dropboxAuthSignal.update(
    new DropboxAuth({
      clientId: "dropbox-client-id",
      accessToken: "dropbox-access-token",
      accessTokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60 * 4),
      fetch: dropboxFetch,
    }),
  )
}

const renderForm = (
  items: ReadonlyArray<string> = [],
  directives: ReadonlyArray<StoredDirectives> = [],
  { everything = false }: { everything?: boolean } = {},
) => {
  const onSubmit = vi.fn()

  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
      }
    >
      <LibrarySyncForm
        librarySync={{
          _id: "library-sync",
          _rev: "1-library-sync",
          rxdbMeta: { lwt: 0 },
          rx_model: "datasource",
          type: "dropbox",
          createdAt: "2026-01-01T00:00:00.000Z",
          modifiedAt: null,
          lastSyncedAt: null,
          syncStatus: null,
          data_v2: { everything, items },
          directives,
        }}
        onSubmit={onSubmit}
        submitLabel="Save"
      />
    </QueryClientProvider>,
  )
  const toSaved = () => onSubmit.mock.lastCall?.[0]

  return { onSubmit, toSaved }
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
  item: { id: string },
  directives: string[],
): StoredDirectives => {
  const target = toItemIdentity("dropbox", { fileId: item.id })

  if (!target) throw new Error("The item has no identity")

  return { target, directives }
}

describe("LibrarySyncForm (Dropbox)", () => {
  beforeEach(() => {
    useValidDropboxToken()
    serveDropbox()
  })

  afterEach(() => {
    cleanup()
    dropboxAuthSignal.update(SIGNAL_RESET)
    vi.clearAllMocks()
  })

  it("connects on its own while the Dropbox token in use stays valid, and shows a pick inside another pick only inside it", async () => {
    renderForm([SCI_FI.id, BOOKS.id])

    const booksItem = await findTreeViewItem(/^Books/)

    expect(screen.queryAllByRole("treeitem", { name: /^Sci-Fi/ })).toEqual([])

    fireEvent.click(within(booksItem).getByText("Books"))

    expect(
      await within(booksItem).findByRole("treeitem", { name: /^Sci-Fi/ }),
    ).toBeTruthy()
    expect(
      within(booksItem).getByRole("treeitem", { name: /^Dune\.epub/ }),
    ).toBeTruthy()
  })

  it("waits for Connect while the Dropbox token in use is not valid", async () => {
    dropboxAuthSignal.update(SIGNAL_RESET)
    renderForm([BOOKS.id])

    expect(await screen.findByRole("button", { name: "Connect" })).toBeTruthy()
    expect(dropboxFetch).not.toHaveBeenCalled()
  })

  it("picks in oboku's tree of the user's Dropbox, then saves the picks and shows each one as a shelf", async () => {
    const { onSubmit, toSaved } = renderForm()

    await screen.findByRole("tree")
    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    const dialog = await screen.findByRole("dialog")
    const booksItem = await within(dialog).findByRole("treeitem", {
      name: /^Books/,
    })

    expect(
      await within(dialog).findByRole("treeitem", { name: /^Comics/ }),
    ).toBeTruthy()
    expect(
      within(dialog).queryByRole("treeitem", { name: /^notes\.docx/ }),
    ).toBeNull()

    fireEvent.click(within(booksItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    await waitFor(function waitForPickerClosed() {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])

    await save(onSubmit)

    expect(toSaved()).toEqual(
      expect.objectContaining({
        data_v2: { everything: false, items: [BOOKS.id] },
        directives: [],
      }),
    )
  })

  it("asks for a pick or Everything, and saves Everything without a pick", async () => {
    const { onSubmit, toSaved } = renderForm()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(
        "Pick at least one folder or file, or check Everything.",
      ),
    ).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    await save(onSubmit)

    expect(toSaved()?.data_v2).toEqual({ everything: true, items: [] })
  })

  it("shows the items at the top of the user's Dropbox for Everything, and reads no stored pick", async () => {
    renderForm([SCI_FI.id], [], { everything: true })

    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])
    expect(ownChipsOf(await findTreeViewItem(/^Comics/))).toEqual(["Shelf"])
    expect(requestedMetadataPaths()).toEqual([])
  })

  it("shows the Not a shelf directive on the folder of a library sync from before picks, and the folders in it as shelves", async () => {
    renderForm([BOOKS.id], [storedFor(BOOKS, ["not-shelf"])])

    const booksItem = await findTreeViewItem(/^Books/)

    expect(ownChipsOf(booksItem)).toEqual(["Not a shelf"])

    fireEvent.click(within(booksItem).getByText("Books"))

    expect(ownChipsOf(await findTreeViewItem(/^Sci-Fi/))).toEqual(["Shelf"])
  })

  it("stores a directive under the identity that the API's Dropbox plugin gives the item", async () => {
    const { onSubmit, toSaved } = renderForm([BOOKS.id])

    await findTreeViewItem(/^Books/)
    await chooseShelf("Books", "Not a shelf")
    await save(onSubmit)

    expect(toSaved()?.directives).toEqual([storedFor(BOOKS, ["not-shelf"])])
  })

  it("shows a pick that Dropbox no longer finds as Not found", async () => {
    renderForm([BOOKS.id, "id:removed"])

    expect(await findTreeViewItem(/^Not found: id:removed/)).toBeTruthy()
    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })

  it("reads a pick again when Dropbox limits the rate", async () => {
    const answerRateLimitOnce = vi
      .fn<(fileId: string) => Response | undefined>()
      .mockReturnValueOnce(answerDropboxError(429, "too_many_requests/.."))
    serveDropbox(answerRateLimitOnce)
    renderForm([BOOKS.id])

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(requestedMetadataPaths()).toEqual([BOOKS.id, BOOKS.id])
  })

  it("forgets a token that Dropbox refuses on Connect, and signs in again", async () => {
    mocks.requestPopup.mockResolvedValue(false)
    dropboxFetch.mockResolvedValue(
      answerDropboxError(401, "invalid_access_token/.."),
    )
    renderForm([BOOKS.id])

    await waitFor(function expectSignInAsked() {
      expect(mocks.requestPopup).toHaveBeenCalledTimes(1)
    })
    expect(dropboxAuthSignal.getValue()?.getAccessToken()).toBeUndefined()
  })

  it("asks to connect again when Dropbox refuses the token", async () => {
    serveDropbox(function refuseToken() {
      return answerDropboxError(401, "expired_access_token/..")
    })
    renderForm([BOOKS.id])

    expect(
      await screen.findByText("Dropbox ended the session. Connect again."),
    ).toBeTruthy()
  })
})
