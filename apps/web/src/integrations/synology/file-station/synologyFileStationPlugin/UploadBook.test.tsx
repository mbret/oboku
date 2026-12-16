import {
  createApiClient,
  ObokuErrorCode,
  type SynologyFileStationBrowseItemDto,
  type SynologyFileStationConnectorDocType,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { type HttpApiClientWeb, HttpClientApiContext } from "../../../../http"
import { HttpClientError } from "../../../../http/httpClient.shared"

const mocks = vi.hoisted(function createUploadMocks() {
  return {
    extractConnectorData: vi.fn(),
    useConnectors: vi.fn(),
  }
})

vi.mock("../../../../connectors/useConnectors", function mockConnectors() {
  return { useConnectors: mocks.useConnectors }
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

vi.mock("../../../../rxdb/RxDbProvider", async function mockRxDbProvider() {
  const { of } = await import("rxjs")
  const database = {
    settings: {
      findOne: function findSettings() {
        return {
          exec: async function readSettings() {
            return { connectors: mocks.useConnectors().data }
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

import { createSynologySessionQueryOptions } from "../../common/useSynologySession"
import { UploadBook } from "./UploadBook"

const API_URL = "https://api.oboku.test"
const STALE_SESSION_ID = "stale-session-id"
const NEW_SESSION_ID = "new-session-id"

const nasConnector: SynologyFileStationConnectorDocType = {
  id: "nas",
  type: "synology-file-station",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "nas-secret",
  proxyThroughServer: true,
}

const ITEMS_BY_FOLDER: Record<string, SynologyFileStationBrowseItemDto[]> = {
  "": [{ type: "folder", hasChildren: true, name: "books", path: "/books" }],
  "/books": [
    {
      type: "file",
      hasChildren: false,
      name: "Dune.epub",
      path: "/books/Dune.epub",
    },
    {
      type: "file",
      hasChildren: false,
      name: "notes.docx",
      path: "/books/notes.docx",
    },
  ],
}

type ServerRequest = { route: string; body: Record<string, string> }

const readServerRequest = async (
  input: Parameters<typeof fetch>[0],
): Promise<ServerRequest> => {
  if (!(input instanceof Request)) throw new Error("Expected a Request")

  return {
    route: new URL(input.url).pathname,
    body: await input.clone().json(),
  }
}

/** oboku's server, which signs in to the NAS and refuses the stale session. */
const answerAsServer = vi.fn<typeof fetch>(
  async function answerAsServer(input) {
    const { route, body } = await readServerRequest(input)

    if (route.endsWith("/sign-in"))
      return Response.json({ sid: NEW_SESSION_ID })

    if (body.sid === STALE_SESSION_ID) {
      return Response.json(
        {
          errors: [
            { code: ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED },
          ],
        },
        { status: 400 },
      )
    }

    return Response.json({ items: ITEMS_BY_FOLDER[body.folderPath ?? ""] })
  },
)

const renderUploadBook = (queryClient = new QueryClient()) => {
  // The dialog only calls the API through `sdkClient`; the double cast lets
  // a client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: async function sendAsTheApp(input: RequestInfo | URL) {
        const response = await answerAsServer(input)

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
  const onClose = vi.fn()

  render(
    <QueryClientProvider client={queryClient}>
      <HttpClientApiContext.Provider value={httpClientApi}>
        <MemoryRouter>
          <UploadBook
            onClose={onClose}
            requestPopup={async () => true}
            TagsSelector={() => null}
            title="Add a book"
          />
        </MemoryRouter>
      </HttpClientApiContext.Provider>
    </QueryClientProvider>,
  )

  return { onClose }
}

const addDune = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  fireEvent.click(await screen.findByText("books"))
  const duneItem = await screen.findByRole("treeitem", { name: /^Dune\.epub/ })
  fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
  fireEvent.click(screen.getByRole("button", { name: "Add 1 book" }))
}

describe("UploadBook (Synology File Station)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("adds the picked supported files of a shared folder by their path", async () => {
    mocks.useConnectors.mockReturnValue({ data: [nasConnector] })
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, password: "dsm-password" },
    })
    const { onClose } = renderUploadBook()

    await addDune()

    expect(onClose).toHaveBeenCalledWith([
      {
        book: { metadata: [{ type: "link", title: "Dune.epub" }] },
        link: {
          type: "synology-file-station",
          data: { connectorId: "nas", filePath: "/books/Dune.epub" },
        },
      },
    ])
    expect(screen.queryByText("notes.docx")).toBeNull()
    const requests = await Promise.all(
      answerAsServer.mock.calls.map(([input]) => readServerRequest(input)),
    )
    expect(requests.map(({ route, body }) => [route, body.folderPath])).toEqual(
      [
        ["/connectors/synology-file-station/sign-in", undefined],
        ["/connectors/synology-file-station/files/list", undefined],
        ["/connectors/synology-file-station/files/list", "/books"],
      ],
    )
  })

  it("signs in again when the NAS refuses the session that the app kept", async () => {
    mocks.useConnectors.mockReturnValue({ data: [nasConnector] })
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, password: "dsm-password" },
    })
    const queryClient = new QueryClient()
    const { queryKey } = createSynologySessionQueryOptions({
      connector: nasConnector,
    })
    queryClient.setQueryData(queryKey, {
      auth: { baseUrl: nasConnector.url, username: nasConnector.username },
      sid: STALE_SESSION_ID,
      proxyThroughServer: true,
      allowSelfSigned: false,
    })
    const { onClose } = renderUploadBook(queryClient)

    await addDune()

    expect(onClose).toHaveBeenCalledTimes(1)
    const requests = await Promise.all(
      answerAsServer.mock.calls.map(([input]) => readServerRequest(input)),
    )
    expect(requests.map(({ route, body }) => [route, body.sid])).toEqual([
      ["/connectors/synology-file-station/files/list", STALE_SESSION_ID],
      ["/connectors/synology-file-station/sign-in", undefined],
      ["/connectors/synology-file-station/files/list", NEW_SESSION_ID],
      ["/connectors/synology-file-station/files/list", NEW_SESSION_ID],
    ])
    expect(queryClient.getQueryData(queryKey)?.sid).toBe(NEW_SESSION_ID)
  })
})
