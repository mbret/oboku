import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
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
import type { FormEventHandler, ReactNode } from "react"
import { SIGNAL_RESET } from "reactjrx"
import {
  beforeAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { userEvent } from "vitest/browser"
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
import {
  answerDropboxError,
  BOOKS,
  dropboxFetch,
  requestedMetadataPaths,
  SCI_FI,
  serveDropbox,
  useValidDropboxToken,
} from "./dropbox.fixture"

const renderForm = (
  items: ReadonlyArray<string> = [],
  directives: ReadonlyArray<StoredDirectives> = [],
  { everything = false }: { everything?: boolean } = {},
) => {
  const onSubmit = vi.fn()

  render(
    <I18nProvider i18n={i18n}>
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
      </QueryClientProvider>
    </I18nProvider>,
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

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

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

  it("asks for a pick or Everything only once the user saves", async () => {
    renderForm()

    await userEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    await userEvent.click(screen.getByRole("checkbox", { name: "Everything" }))

    expect(
      screen.queryByText(
        "Pick at least one folder or file, or check Everything.",
      ),
    ).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(
        "Pick at least one folder or file, or check Everything.",
      ),
    ).toBeTruthy()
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
