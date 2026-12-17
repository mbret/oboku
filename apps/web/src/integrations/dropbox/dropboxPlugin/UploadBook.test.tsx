import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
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
import { dropboxAuthSignal } from "./lib/auth"

const mocks = vi.hoisted(function createUploadBookMocks() {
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

import { UploadBook } from "./UploadBook"
import { DUNE, serveDropbox, useValidDropboxToken } from "./dropbox.fixture"

const renderUploadBook = () => {
  const onClose = vi.fn()

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <UploadBook
          onClose={onClose}
          requestPopup={mocks.requestPopup}
          TagsSelector={function NoTagsSelector() {
            return null
          }}
          title="Add a book from Dropbox"
        />
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { onClose }
}

const findTreeItem = async (name: RegExp) => {
  const item = (await screen.findAllByRole("treeitem", { name })).at(-1)

  if (!item) throw new Error(`${name} is not in the tree`)

  return item
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("UploadBook (Dropbox)", () => {
  beforeEach(() => {
    serveDropbox()
  })

  afterEach(() => {
    cleanup()
    dropboxAuthSignal.update(SIGNAL_RESET)
    vi.clearAllMocks()
  })

  it("adds the book files picked in oboku's tree of the user's Dropbox, by file id", async () => {
    useValidDropboxToken()
    const { onClose } = renderUploadBook()

    await findTreeItem(/^Comics/)
    expect(screen.queryByText("notes.docx")).toBeNull()
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull()

    fireEvent.click(await screen.findByText("Books"))
    const duneItem = await findTreeItem(/Dune\.epub/)

    fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(screen.getByRole("button", { name: "Add 1 book" }))

    expect(onClose).toHaveBeenCalledWith([
      {
        book: { metadata: [{ type: "link", title: "Dune.epub" }] },
        link: { type: "dropbox", data: { fileId: DUNE.id } },
      },
    ])
    expect(mocks.requestPopup).not.toHaveBeenCalled()
  })

  it("closes without books when the user declines the Dropbox sign-in", async () => {
    mocks.requestPopup.mockResolvedValue(false)
    const { onClose } = renderUploadBook()

    await waitFor(function waitForClose() {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(onClose).toHaveBeenCalledWith()
  })
})
