import {
  createApiClient,
  ObokuErrorCode,
  type SynologyFileStationConnectorDocType,
} from "@oboku/shared"
import {
  mapSynologyFileStationItemToBrowseItem,
  type SynologyFileStationItem,
} from "@oboku/synology"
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
import { afterEach, describe, expect, it, vi } from "vitest"
import { type HttpApiClientWeb, HttpClientApiContext } from "../../../../http"
import { HttpClientError } from "../../../../http/httpClient.shared"

const mocks = vi.hoisted(function createLibrarySyncFormMocks() {
  return { extractConnectorData: vi.fn() }
})

vi.mock(
  "../../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

vi.mock("../../../../connectors/ConnectorSelector", function mockSelector() {
  return {
    ConnectorSelector: function FakeConnectorSelector() {
      return null
    },
  }
})

vi.mock(
  "../../../plugins/common/LibrarySyncFormLayout",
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

vi.mock("../../../../rxdb/RxDbProvider", async function mockRxDbProvider() {
  const { of } = await import("rxjs")
  const database = {
    settings: {
      findOne: function findSettings() {
        return {
          exec: async function readSettings() {
            return { connectors: listSavedConnectors() }
          },
        }
      },
    },
  }

  return {
    getLatestDatabase: function getFakeDatabase() {
      return of(database)
    },
  }
})

import { LibrarySyncForm } from "./LibrarySyncForm"

const fileStationConnector: SynologyFileStationConnectorDocType = {
  id: "file-station-connector",
  type: "synology-file-station",
  url: "https://nas.example.com",
  username: "reader",
  passwordAsSecretId: "file-station-secret",
}

function listSavedConnectors() {
  return [fileStationConnector]
}

const BOOKS: SynologyFileStationItem = {
  isdir: true,
  name: "books",
  path: "/books",
}
const COMICS: SynologyFileStationItem = {
  isdir: true,
  name: "comics",
  path: "/comics",
}
const SCI_FI: SynologyFileStationItem = {
  isdir: true,
  name: "Sci-Fi",
  path: "/books/Sci-Fi",
}
const EMMA: SynologyFileStationItem = {
  isdir: false,
  name: "Emma.epub",
  path: "/books/Emma.epub",
}

const SHARES = [BOOKS, COMICS]
const FILES_BY_FOLDER: Record<string, SynologyFileStationItem[]> = {
  "/books": [SCI_FI, EMMA],
}
const ITEMS_BY_PATH = new Map(
  [BOOKS, COMICS, SCI_FI, EMMA].map((item) => [item.path, item]),
)

const NO_SUCH_FILE = 408

/** Starts a fake NAS that answers the File Station API. */
const serveFileStation = () =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveFileStationRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const api = url.searchParams.get("api")
      const method = url.searchParams.get("method")

      if (api === "SYNO.API.Auth") {
        return Response.json({ success: true, data: { sid: "sid" } })
      }

      if (method === "list_share") {
        return Response.json({
          success: true,
          data: { shares: SHARES, total: SHARES.length },
        })
      }

      if (method === "list") {
        const folderPath = JSON.parse(url.searchParams.get("folder_path") ?? "")
        const files = FILES_BY_FOLDER[folderPath] ?? []

        return Response.json({
          success: true,
          data: { files, total: files.length },
        })
      }

      const [path] = JSON.parse(url.searchParams.get("path") ?? "[]")
      const item = ITEMS_BY_PATH.get(path)

      return Response.json({
        success: true,
        data: { files: [item ?? { code: NO_SUCH_FILE, path }] },
      })
    })

const OBOKU_FILE_STATION_ROUTES =
  "https://api.oboku.test/connectors/synology-file-station/"

/**
 * Starts a fake of oboku's server, for a connector that uses it as a proxy. It
 * answers as the API does for the NAS of `serveFileStation`.
 */
const serveFileStationThroughOboku = () =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveObokuRequest(input) {
      const request = input instanceof Request ? input : new Request(input)
      const route = request.url.replace(OBOKU_FILE_STATION_ROUTES, "")
      const body: { folderPath?: string; path?: string } = await request.json()

      if (route === "sign-in") return Response.json({ sid: "sid" })

      if (route === "files/list") {
        const items = body.folderPath
          ? (FILES_BY_FOLDER[body.folderPath] ?? [])
          : SHARES

        return Response.json({
          items: items.map(mapSynologyFileStationItemToBrowseItem),
        })
      }

      const item = ITEMS_BY_PATH.get(body.path ?? "")

      return item
        ? Response.json(mapSynologyFileStationItemToBrowseItem(item))
        : Response.json(
            { errors: [{ code: ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND }] },
            { status: 404 },
          )
    })

// The form reaches oboku's API only through `sdkClient`, for a connector that
// uses it as a proxy. The double cast lets that client stand in for the full one.
const httpClientApi = {
  sdkClient: createApiClient({
    baseUrl: "https://api.oboku.test",
    throwOnError: true,
    fetch: async function sendAsTheApp(input: RequestInfo | URL) {
      const response = await fetch(input)

      if (response.ok) return response

      throw new HttpClientError(
        {
          response,
          data: await response.json(),
          status: response.status,
          statusText: response.statusText,
          headers: {},
          config: { input },
        },
        undefined,
      )
    },
  }),
} as unknown as HttpApiClientWeb

const renderForm = (items: ReadonlyArray<string> = []) => {
  const onSubmit = vi.fn()

  render(
    <QueryClientProvider client={new QueryClient()}>
      <HttpClientApiContext.Provider value={httpClientApi}>
        <LibrarySyncForm
          librarySync={{
            _id: "library-sync",
            _rev: "1-library-sync",
            rxdbMeta: { lwt: 0 },
            rx_model: "datasource",
            type: "synology-file-station",
            createdAt: "2026-01-01T00:00:00.000Z",
            modifiedAt: null,
            lastSyncedAt: null,
            syncStatus: null,
            data_v2: { connectorId: fileStationConnector.id, items },
            directives: [],
          }}
          onSubmit={onSubmit}
          submitLabel="Save"
        />
      </HttpClientApiContext.Provider>
    </QueryClientProvider>,
  )

  return { onSubmit }
}

const answerConnectorData = (proxyThroughServer = false) => {
  mocks.extractConnectorData.mockResolvedValue({
    data: { ...fileStationConnector, proxyThroughServer, password: "pass" },
  })
}

const findTreeViewItem = async (name: RegExp) => {
  const [item] = await screen.findAllByRole("treeitem", { name })

  if (!item) throw new Error(`${name} is not in the tree view`)

  return item
}

const chooseShelf = async (itemName: string) => {
  fireEvent.click(
    screen.getByRole("button", { name: `Directives of ${itemName}` }),
  )
  const dialog = await screen.findByRole("dialog", {
    name: `Directives of ${itemName}`,
  })

  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Shelf" }))
  fireEvent.click(await screen.findByRole("option", { name: "Shelf" }))
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }))
}

const save = async (onSubmit: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole("button", { name: "Save" }))

  await waitFor(function expectSubmitted() {
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
}

describe("LibrarySyncForm (Synology File Station)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it("lists the shared folders on Pick, and saves the picks by their path", async () => {
    answerConnectorData()
    serveFileStation()
    const { onSubmit } = renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    const dialog = await screen.findByRole("dialog")
    const booksItem = await within(dialog).findByRole("treeitem", {
      name: /^books/,
    })

    fireEvent.click(within(booksItem).getByText("books"))
    const emmaItem = await within(dialog).findByRole("treeitem", {
      name: /^Emma\.epub/,
    })
    const comicsItem = within(dialog).getByRole("treeitem", {
      name: /^comics/,
    })

    fireEvent.click(within(emmaItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(comicsItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    expect(await screen.findByText("You picked 2 location(s)")).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.data_v2).toEqual({
      connectorId: fileStationConnector.id,
      everything: false,
      items: expect.arrayContaining([EMMA.path, COMICS.path]),
    })
  })

  it("shows each shared folder as a shelf with Everything, and saves Everything without a pick", async () => {
    answerConnectorData()
    serveFileStation()
    const { onSubmit } = renderForm()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      within(await findTreeViewItem(/^books/)).getByText("Shelf"),
    ).toBeTruthy()
    expect(
      within(await findTreeViewItem(/^comics/)).getByText("Shelf"),
    ).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.data_v2).toEqual({
      connectorId: fileStationConnector.id,
      everything: true,
      items: [],
    })
  })

  it("stores a directive under the identity that the API's File Station plugin gives the item", async () => {
    answerConnectorData()
    serveFileStation()
    const { onSubmit } = renderForm([BOOKS.path])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    fireEvent.click(within(await findTreeViewItem(/^books/)).getByText("books"))
    await findTreeViewItem(/^Sci-Fi/)
    await chooseShelf("Sci-Fi")
    await save(onSubmit)

    expect(onSubmit.mock.lastCall?.[0]?.directives).toEqual([
      {
        target: { connectorId: fileStationConnector.id, filePath: SCI_FI.path },
        directives: ["shelf"],
      },
    ])
  })

  it("shows a pick that the NAS no longer finds as Not found", async () => {
    answerConnectorData()
    serveFileStation()
    renderForm(["/books/Gone.epub", COMICS.path])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      await findTreeViewItem(/^Not found: \/books\/Gone\.epub/),
    ).toBeTruthy()
    expect(await findTreeViewItem(/^comics/)).toBeTruthy()
  })

  it("shows a pick that the NAS no longer finds as Not found, through oboku's server", async () => {
    answerConnectorData(true)
    serveFileStationThroughOboku()
    renderForm(["/books/Gone.epub", COMICS.path])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      await findTreeViewItem(/^Not found: \/books\/Gone\.epub/),
    ).toBeTruthy()
    expect(await findTreeViewItem(/^comics/)).toBeTruthy()
  })
})
