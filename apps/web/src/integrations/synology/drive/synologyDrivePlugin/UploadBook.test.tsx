import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../../i18n/activateLocale"
import {
  createApiClient,
  type SynologyDriveBrowseItemDto,
  type SynologyDriveConnectorDocType,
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
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"
import { type HttpApiClientWeb, HttpClientApiContext } from "../../../../http"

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
  const { createFakeSettingsDatabaseModule } = await import(
    "../../common/testing/fakeSettingsDatabase"
  )

  return createFakeSettingsDatabaseModule(function listSavedConnectors() {
    return mocks.useConnectors().data
  })
})

import { UploadBook } from "./UploadBook"

const API_URL = "https://api.oboku.test"

const nasConnector: SynologyDriveConnectorDocType = {
  id: "nas",
  type: "synology-drive",
  url: "https://nas.example.com:5001",
  username: "reader",
  passwordAsSecretId: "nas-secret",
  proxyThroughServer: true,
}

const ITEMS_BY_NODE: Record<string, SynologyDriveBrowseItemDto[]> = {
  "": [
    {
      id: "root:my-drive",
      type: "folder",
      hasChildren: true,
      name: "My Drive",
    },
  ],
  "root:my-drive": [
    {
      id: "file:882614127090888705",
      fileId: "882614127090888705",
      type: "file",
      hasChildren: false,
      name: "Dune.epub",
      path: "/mydrive/Dune.epub",
    },
    {
      id: "file:882614127090888706",
      fileId: "882614127090888706",
      type: "file",
      hasChildren: false,
      name: "notes.docx",
      path: "/mydrive/notes.docx",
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

/** oboku's server, which signs in to the NAS and lists its folders. */
const answerAsServer = vi.fn<typeof fetch>(
  async function answerAsServer(input) {
    const { route, body } = await readServerRequest(input)

    if (route.endsWith("/sign-in")) return Response.json({ sid: "session-id" })

    return Response.json({ items: ITEMS_BY_NODE[body.nodeId ?? ""] })
  },
)

const renderUploadBook = () => {
  // The dialog only calls the API through `sdkClient`; the double cast lets
  // a client on a stubbed fetch stand in for the full client.
  const httpClientApi = {
    sdkClient: createApiClient({
      baseUrl: API_URL,
      throwOnError: true,
      fetch: answerAsServer,
    }),
  } as unknown as HttpApiClientWeb
  const onClose = vi.fn()

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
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
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { onClose }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("UploadBook (Synology Drive)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("adds the picked supported files by their file id", async () => {
    mocks.useConnectors.mockReturnValue({ data: [nasConnector] })
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...nasConnector, password: "dsm-password" },
    })
    const { onClose } = renderUploadBook()

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    fireEvent.click(await screen.findByText("My Drive"))
    const duneItem = await screen.findByRole("treeitem", {
      name: /^Dune\.epub/,
    })
    fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(screen.getByRole("button", { name: "Add 1 book" }))

    expect(onClose).toHaveBeenCalledWith([
      {
        book: { metadata: [{ type: "link", title: "Dune.epub" }] },
        link: {
          type: "synology-drive",
          data: { connectorId: "nas", fileId: "882614127090888705" },
        },
      },
    ])
    expect(screen.queryByText("notes.docx")).toBeNull()
    const requests = await Promise.all(
      answerAsServer.mock.calls.map(([input]) => readServerRequest(input)),
    )
    expect(requests.map(({ route, body }) => [route, body.nodeId])).toEqual([
      ["/connectors/synology-drive/sign-in", undefined],
      ["/connectors/synology-drive/files/list", undefined],
      ["/connectors/synology-drive/files/list", "root:my-drive"],
    ])
  })
})
