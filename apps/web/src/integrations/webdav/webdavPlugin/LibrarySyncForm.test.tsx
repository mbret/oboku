import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import {
  ObokuErrorCode,
  type StoredDirectives,
  type WebdavConnectorDocType,
  type WebdavDirectoryItemDto,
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
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"
import { HttpClientApiContext } from "../../../http"
import { createTestHttpClientApi } from "../../plugins/common/testing/testHttpClientApi"

const mocks = vi.hoisted(function stubFetchBeforeWebdavBindsIt() {
  const fetch = vi.fn<typeof globalThis.fetch>()
  vi.stubGlobal("fetch", fetch)

  return { extractConnectorData: vi.fn(), fetch }
})

vi.mock(
  "../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

vi.mock("../../../connectors/ConnectorSelector", function mockSelector() {
  return {
    ConnectorSelector: function FakeConnectorSelector() {
      return null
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

const DAV_ORIGIN = "https://dav.example.test"
/** The WebDAV root of the server, where the connector's URL points. */
const DAV_ROOT = "/remote.php/dav/files/reader"
const API_URL = "https://api.oboku.test"

const webdavConnector: WebdavConnectorDocType = {
  id: "webdav-connector",
  type: "webdav",
  url: `${DAV_ORIGIN}${DAV_ROOT}`,
  username: "reader",
  passwordAsSecretId: "webdav-secret",
}

type FakeItem = { path: string; isFolder: boolean }

const folderAt = (path: string): FakeItem => ({ path, isFolder: true })
const bookAt = (path: string): FakeItem => ({ path, isFolder: false })

const MY_BOOKS = folderAt("/My Books")
const COMICS = folderAt("/Comics")
const SCI_FI = folderAt("/My Books/Sci-Fi")
const DUNE = bookAt("/My Books/Dune (1965).epub")

/** The content of each folder, by its path from the WebDAV root. */
const FOLDERS: Record<string, ReadonlyArray<FakeItem>> = {
  "/": [MY_BOOKS, COMICS],
  "/My Books": [SCI_FI, DUNE],
  "/My Books/Sci-Fi": [],
  "/Comics": [],
}

/** An answer of the server, whose hrefs encode the path, as a server does. */
const toResponseXml = ({ path, isFolder }: FakeItem) => {
  const href = `${DAV_ROOT}${encodeURI(path)}${isFolder ? "/" : ""}`
  const props = isFolder
    ? "<d:resourcetype><d:collection/></d:resourcetype>"
    : "<d:resourcetype/><d:getcontenttype>application/epub+zip</d:getcontenttype>"

  return `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
}

const toDirectoryItem = ({
  path,
  isFolder,
}: FakeItem): WebdavDirectoryItemDto => ({
  filename: path,
  basename: path.slice(path.lastIndexOf("/") + 1),
  type: isFolder ? "directory" : "file",
  mime: isFolder ? undefined : "application/epub+zip",
})

const answerFolderListing = (path: string) => {
  const content = FOLDERS[path]

  if (!content) return new Response("", { status: 404 })

  const responses = [folderAt(path), ...content].map(toResponseXml).join("")

  return new Response(
    `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>`,
    {
      status: 207,
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    },
  )
}

const answerFolderListingThroughOboku = async (request: Request) => {
  const { path }: { path: string } = await request.json()
  const content = FOLDERS[path]

  return content
    ? Response.json({ items: content.map(toDirectoryItem) })
    : Response.json(
        { errors: [{ code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND }] },
        { status: 404 },
      )
}

/**
 * Starts a fake WebDAV server, and a fake of oboku's server that lists its
 * folders for a connector that uses it as a proxy.
 */
const serveWebdav = () => {
  const listedFolder = vi.fn<(path: string) => void>()

  mocks.fetch.mockImplementation(async function serveRequest(input, init) {
    const request = input instanceof Request ? input : new Request(input, init)
    const url = new URL(request.url)

    if (url.origin === API_URL) return answerFolderListingThroughOboku(request)

    const pathFromRoot = decodeURIComponent(url.pathname.slice(DAV_ROOT.length))
    const folderPath = pathFromRoot.replace(/(.)\/$/, "$1") || "/"

    listedFolder(folderPath)

    return answerFolderListing(folderPath)
  })

  return { listedFolder }
}

const httpClientApi = createTestHttpClientApi({
  baseUrl: API_URL,
  fetch: function sendToStubbedFetch(input) {
    return fetch(input)
  },
})

const renderForm = ({
  items = [],
  directives = [],
}: {
  items?: ReadonlyArray<string>
  directives?: ReadonlyArray<StoredDirectives>
} = {}) => {
  const onSubmit = vi.fn()

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <HttpClientApiContext.Provider value={httpClientApi}>
          <LibrarySyncForm
            librarySync={{
              _id: "library-sync",
              _rev: "1-library-sync",
              rxdbMeta: { lwt: 0 },
              rx_model: "datasource",
              type: "webdav",
              createdAt: "2026-01-01T00:00:00.000Z",
              modifiedAt: null,
              lastSyncedAt: null,
              syncStatus: null,
              data_v2: { connectorId: webdavConnector.id, items },
              directives,
            }}
            onSubmit={onSubmit}
            submitLabel="Save"
          />
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { onSubmit }
}

const answerConnectorData = (proxyThroughServer = false) => {
  mocks.extractConnectorData.mockResolvedValue({
    data: { ...webdavConnector, proxyThroughServer, password: "pass" },
  })
}

const findTreeViewItem = async (name: RegExp) => {
  const [item] = await screen.findAllByRole("treeitem", { name })

  if (!item) throw new Error(`${name} is not in the tree view`)

  return item
}

const chooseNotShelf = async (itemName: string) => {
  fireEvent.click(
    screen.getByRole("button", { name: `Directives of ${itemName}` }),
  )
  const dialog = await screen.findByRole("dialog", {
    name: `Directives of ${itemName}`,
  })

  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Shelf" }))
  fireEvent.click(await screen.findByRole("option", { name: "Not a shelf" }))
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }))
}

const save = async (onSubmit: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole("button", { name: "Save" }))

  await waitFor(function expectSubmitted() {
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("LibrarySyncForm (WebDAV)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("lists the connector's URL on Pick, and saves the picks by their decoded path from that URL", async () => {
    answerConnectorData()
    serveWebdav()
    const { onSubmit } = renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    const dialog = await screen.findByRole("dialog")
    const myBooksItem = await within(dialog).findByRole("treeitem", {
      name: /^My Books/,
    })

    fireEvent.click(within(myBooksItem).getByText("My Books"))
    const duneItem = await within(dialog).findByRole("treeitem", {
      name: /^Dune \(1965\)\.epub/,
    })
    const comicsItem = within(dialog).getByRole("treeitem", {
      name: /^Comics/,
    })

    fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(comicsItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    expect(await screen.findByText("You picked 2 location(s)")).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.data_v2).toEqual({
      connectorId: webdavConnector.id,
      everything: false,
      items: expect.arrayContaining([DUNE.path, COMICS.path]),
    })
  })

  it("shows each folder at the connector's URL as a shelf with Everything, and saves Everything without a pick", async () => {
    answerConnectorData()
    serveWebdav()
    const { onSubmit } = renderForm()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      within(await findTreeViewItem(/^My Books/)).getByText("Shelf"),
    ).toBeTruthy()
    expect(
      within(await findTreeViewItem(/^Comics/)).getByText("Shelf"),
    ).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.data_v2).toEqual({
      connectorId: webdavConnector.id,
      everything: true,
      items: [],
    })
  })

  it("stores a directive under the identity that the API's WebDAV plugin gives the item", async () => {
    answerConnectorData()
    serveWebdav()
    const { onSubmit } = renderForm({ items: [MY_BOOKS.path] })

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    await findTreeViewItem(/^My Books/)
    await chooseNotShelf("My Books")
    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.directives).toEqual([
      {
        target: { connectorId: webdavConnector.id, filePath: MY_BOOKS.path },
        directives: ["not-shelf"],
      },
    ])
  })

  it("shows a stored directive on the item it targets", async () => {
    answerConnectorData()
    serveWebdav()
    renderForm({
      items: [MY_BOOKS.path],
      directives: [
        {
          target: { connectorId: webdavConnector.id, filePath: MY_BOOKS.path },
          directives: ["not-shelf"],
        },
      ],
    })

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    const myBooksItem = await findTreeViewItem(/^My Books/)
    fireEvent.click(within(myBooksItem).getByText("My Books"))

    expect(
      within(await findTreeViewItem(/^Sci-Fi/)).getByText("Shelf"),
    ).toBeTruthy()
  })

  it("lists the folder of several picks once", async () => {
    answerConnectorData()
    const { listedFolder } = serveWebdav()
    renderForm({ items: [DUNE.path, SCI_FI.path] })

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    await findTreeViewItem(/^Dune \(1965\)\.epub/)
    await findTreeViewItem(/^Sci-Fi/)

    expect(
      listedFolder.mock.calls.filter(([path]) => path === MY_BOOKS.path),
    ).toHaveLength(1)
  })

  it.each([
    ["from the browser", false],
    ["through oboku's server", true],
  ])(
    "shows a pick that the server no longer finds as Not found, %s",
    async (_, proxyThroughServer) => {
      answerConnectorData(proxyThroughServer)
      serveWebdav()
      renderForm({
        items: ["/My Books/Gone.epub", "/Gone/Emma.epub", COMICS.path],
      })

      fireEvent.click(screen.getByRole("button", { name: "Connect" }))

      expect(
        await findTreeViewItem(/^Not found: \/My Books\/Gone\.epub/),
      ).toBeTruthy()
      expect(
        await findTreeViewItem(/^Not found: \/Gone\/Emma\.epub/),
      ).toBeTruthy()
      expect(await findTreeViewItem(/^Comics/)).toBeTruthy()
    },
  )
})
