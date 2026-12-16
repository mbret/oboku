import {
  createApiClient,
  ObokuErrorCode,
  type StoredDirectives,
  type SynologyDriveConnectorDocType,
  toItemIdentity,
} from "@oboku/shared"
import {
  buildSynologyDriveRootBrowseItems,
  getSynologyDriveItemFileId,
  mapSynologyDriveItemToBrowseItem,
  parseSynologyDriveGetItemPayload,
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
  return {
    extractConnectorData: vi.fn(),
    isMasterKeyRemembered: vi.fn(() => false),
  }
})

vi.mock(
  "../../../../auth/AuthorizeActionDialog",
  async function mockAuthorizeActionDialog(importOriginal) {
    return {
      ...(await importOriginal<
        typeof import("../../../../auth/AuthorizeActionDialog")
      >()),
      isMasterKeyRemembered: mocks.isMasterKeyRemembered,
    }
  },
)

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
    ConnectorSelector: function FakeConnectorSelector({
      onChange,
    }: {
      onChange: (event: { target: { value: string } }) => void
    }) {
      return (
        <button
          type="button"
          onClick={function selectOtherConnector() {
            onChange({ target: { value: "other-synology-connector" } })
          }}
        >
          Select another connector
        </button>
      )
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

const synologyDriveConnector: SynologyDriveConnectorDocType = {
  id: "synology-drive-connector",
  type: "synology-drive",
  url: "https://nas.example.com",
  username: "reader",
  passwordAsSecretId: "synology-drive-secret",
}

function listSavedConnectors() {
  return [
    synologyDriveConnector,
    { ...synologyDriveConnector, id: "other-synology-connector" },
  ]
}

const BOOKS = {
  file_id: 101,
  name: "Books",
  type: "dir",
  display_path: "/mydrive/Books",
}
const COMICS = {
  file_id: 102,
  name: "Comics",
  type: "dir",
  display_path: "/mydrive/Comics",
}
const SCI_FI = {
  file_id: "882614127090888705",
  permanent_id: "pBxUW1Fr",
  name: "Sci-Fi",
  type: "dir",
  display_path: "/mydrive/Books/Sci-Fi",
}
const MANGA = {
  file_id: 104,
  name: "Manga [oboku~not-shelf]",
  type: "dir",
  display_path: "/mydrive/Books/Manga [oboku~not-shelf]",
}
const EMMA = {
  file_id: 105,
  name: "Emma.pdf",
  type: "file",
  display_path: "/mydrive/Books/Emma.pdf",
}

const SHARED = {
  file_id: 201,
  name: "Shared",
  type: "dir",
  display_path: "/team-folders/Shared",
}

const ITEMS_BY_PATH: Record<string, unknown[]> = {
  "/mydrive/": [BOOKS, COMICS],
  "id:101": [SCI_FI, MANGA, EMMA],
}

const TEAM_FOLDERS = [SHARED]

const ITEMS_BY_ID = new Map(
  [BOOKS, COMICS, SCI_FI, MANGA, EMMA, SHARED].map((item) => [
    `id:${item.file_id}`,
    item,
  ]),
)

const SID_NOT_FOUND = 119
const UNKNOWN_ERROR = 100

/** Starts a fake NAS, which knows none of the sessions of the earlier ones. */
const serveSynologyDrive = (
  toGetErrorCode: (path: string) => number | undefined = () => undefined,
) => {
  const sids = new Set<string>()

  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveSynologyDriveRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const api = url.searchParams.get("api")
      const method = url.searchParams.get("method")
      const path = url.searchParams.get("path") ?? ""

      if (api === "SYNO.API.Auth") {
        const sid = crypto.randomUUID()

        sids.add(sid)

        return Response.json({ success: true, data: { sid } })
      }

      const isSessionKnown = sids.has(url.searchParams.get("_sid") ?? "")

      if (!isSessionKnown) {
        return Response.json({
          success: false,
          error: { code: SID_NOT_FOUND },
        })
      }

      if (api === "SYNO.SynologyDrive.TeamFolders") {
        return Response.json({ success: true, data: { items: TEAM_FOLDERS } })
      }

      if (method === "get") {
        const errorCode = toGetErrorCode(path)

        if (errorCode) {
          return Response.json({ success: false, error: { code: errorCode } })
        }

        const item = ITEMS_BY_ID.get(path)

        return Response.json(
          item
            ? { success: true, data: item }
            : { success: false, error: { code: 1002 } },
        )
      }

      return Response.json({
        success: true,
        data: { items: ITEMS_BY_PATH[path] ?? [] },
      })
    })
}

const OBOKU_SYNOLOGY_DRIVE_ROUTES =
  "https://api.oboku.test/connectors/synology-drive/"

const toBrowseItem = (item: unknown) =>
  mapSynologyDriveItemToBrowseItem(
    parseSynologyDriveGetItemPayload({ success: true, data: item }),
  )

const toBrowseItems = (nodeId: string | undefined) => {
  if (!nodeId)
    return buildSynologyDriveRootBrowseItems({ hasTeamFolders: true })

  if (nodeId === "root:team-folders") return TEAM_FOLDERS.map(toBrowseItem)

  const path =
    nodeId === "root:my-drive" ? "/mydrive/" : nodeId.replace("folder:", "id:")

  return (ITEMS_BY_PATH[path] ?? []).map(toBrowseItem)
}

const answerApiError = (status: number, code: ObokuErrorCode) =>
  Response.json({ errors: [{ code }] }, { status })

/**
 * Starts a fake of oboku's server, for a connector that uses it as a proxy. It
 * answers as the API does for the NAS of `serveSynologyDrive`, and knows none
 * of the sessions of the earlier ones.
 */
const serveSynologyDriveThroughOboku = (
  toGetErrorCode: (path: string) => number | undefined = () => undefined,
) => {
  const sids = new Set<string>()

  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveObokuRequest(input) {
      const request = input instanceof Request ? input : new Request(input)
      const route = request.url.replace(OBOKU_SYNOLOGY_DRIVE_ROUTES, "")
      const body: { sid?: string; nodeId?: string; fileId?: string } =
        await request.json()

      if (route === "sign-in") {
        const sid = crypto.randomUUID()

        sids.add(sid)

        return Response.json({ sid })
      }

      const isSessionKnown = sids.has(body.sid ?? "")

      if (!isSessionKnown) {
        return answerApiError(
          400,
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
        )
      }

      if (route === "files/list") {
        return Response.json({ items: toBrowseItems(body.nodeId) })
      }

      const path = `id:${body.fileId}`
      const errorCode = toGetErrorCode(path)

      if (errorCode === SID_NOT_FOUND) {
        return answerApiError(
          400,
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
        )
      }

      const item = errorCode ? undefined : ITEMS_BY_ID.get(path)

      return item
        ? Response.json(toBrowseItem(item))
        : answerApiError(404, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)
    })
}

const toTargetOf = (
  item: Parameters<typeof getSynologyDriveItemFileId>[0],
  connectorId = synologyDriveConnector.id,
) =>
  toItemIdentity("synology-drive", {
    connectorId,
    fileId: getSynologyDriveItemFileId(item),
  })

const storedFor = (
  item: Parameters<typeof getSynologyDriveItemFileId>[0],
  directives: string[],
  connectorId?: string,
): StoredDirectives => {
  const target = toTargetOf(item, connectorId)

  if (!target) throw new Error("The item has no identity")

  return { target, directives }
}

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

const renderForm = (
  items: ReadonlyArray<string> = [],
  directives: ReadonlyArray<StoredDirectives> = [],
  { everything = false }: { everything?: boolean } = {},
) => {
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
            type: "synology-drive",
            createdAt: "2026-01-01T00:00:00.000Z",
            modifiedAt: null,
            lastSyncedAt: null,
            syncStatus: null,
            data_v2: {
              connectorId: synologyDriveConnector.id,
              everything,
              items,
            },
            directives,
          }}
          onSubmit={onSubmit}
          submitLabel="Save"
        />
      </HttpClientApiContext.Provider>
    </QueryClientProvider>,
  )
  const toSavedDirectives = () => onSubmit.mock.lastCall?.[0]?.directives

  return { onSubmit, toSavedDirectives }
}

const answerConnectorData = () => {
  mocks.extractConnectorData.mockResolvedValue({
    data: { ...synologyDriveConnector, password: "nas-password" },
  })
}

const answerProxiedConnectorData = () => {
  mocks.extractConnectorData.mockResolvedValue({
    data: {
      ...synologyDriveConnector,
      proxyThroughServer: true,
      password: "nas-password",
    },
  })
}

const connectWithSynologyDrive = async () => {
  answerConnectorData()
  serveSynologyDrive()
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  await screen.findByRole("tree")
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

describe("LibrarySyncForm (Synology Drive)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it("connects on Pick, then saves the picks and shows each one as a shelf", async () => {
    answerConnectorData()
    serveSynologyDrive()
    const { onSubmit } = renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )

    const dialog = await screen.findByRole("dialog")
    const myDriveItem = await within(dialog).findByRole("treeitem", {
      name: /^My Drive/,
    })

    expect(
      within(myDriveItem).queryByRole("checkbox", { hidden: true }),
    ).toBeNull()

    fireEvent.click(within(dialog).getByText("My Drive"))
    const booksItem = await within(dialog).findByRole("treeitem", {
      name: /^Books/,
    })

    fireEvent.click(within(booksItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    await waitFor(function waitForPickerClosed() {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])
    expect(screen.getByText("You picked 1 location(s)")).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        data_v2: {
          connectorId: synologyDriveConnector.id,
          everything: false,
          items: [getSynologyDriveItemFileId(BOOKS)],
        },
        directives: [],
      }),
    )
  })

  it("saves Everything without a pick", async () => {
    const { onSubmit } = renderForm()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    await save(onSubmit)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        data_v2: {
          connectorId: synologyDriveConnector.id,
          everything: true,
          items: [],
        },
      }),
    )
  })

  it("asks for a pick or Everything", async () => {
    const { onSubmit } = renderForm()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(
        "Pick at least one folder or file, or check Everything.",
      ),
    ).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))

    await waitFor(function expectErrorCleared() {
      expect(
        screen.queryByText(
          "Pick at least one folder or file, or check Everything.",
        ),
      ).toBeNull()
    })
  })

  it("shows My Drive and Team Folders for Everything as locked Not a shelf, with each item in them at the top of the library", async () => {
    renderForm([], [], { everything: true })

    await connectWithSynologyDrive()

    for (const name of [/^My Drive/, /^Team Folders/]) {
      const groupItem = await findTreeViewItem(name)

      expect(ownChipsOf(groupItem)).toEqual(["Not a shelf"])
      expect(within(groupItem).getByTestId("LockRoundedIcon")).toBeTruthy()
    }
    for (const name of [/^Books/, /^Comics/, /^Shared/]) {
      expect(ownChipsOf(await findTreeViewItem(name))).toEqual(["Shelf"])
    }
    for (const groupName of ["My Drive", "Team Folders"]) {
      expect(
        screen.queryByRole("button", { name: `Directives of ${groupName}` }),
      ).toBeNull()
    }
    expect(
      screen.getByRole("button", { name: "Directives of Shared" }),
    ).toBeTruthy()
  })

  it("reads no stored pick from the NAS while Everything is checked", async () => {
    renderForm([getSynologyDriveItemFileId(BOOKS)], [], { everything: true })

    await connectWithSynologyDrive()
    await findTreeViewItem(/^Comics/)

    const requestedMethods = vi
      .mocked(globalThis.fetch)
      .mock.calls.map(function toRequestedMethod([input]) {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        )

        return url.searchParams.get("method")
      })

    expect(requestedMethods).not.toContain("get")
  })

  it("shows the stored picks again when Everything is unchecked", async () => {
    renderForm([getSynologyDriveItemFileId(BOOKS)], [], { everything: true })

    await connectWithSynologyDrive()
    await findTreeViewItem(/^Comics/)

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))

    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])
    await waitFor(function expectEverythingItemsGone() {
      expect(screen.queryByRole("treeitem", { name: /^Comics/ })).toBeNull()
    })
  })

  it("leaves out a pick inside another pick", async () => {
    answerConnectorData()
    serveSynologyDrive()
    const { onSubmit } = renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    const dialog = await screen.findByRole("dialog")

    fireEvent.click(await within(dialog).findByText("My Drive"))
    const booksItem = await within(dialog).findByRole("treeitem", {
      name: /^Books/,
    })

    fireEvent.click(within(booksItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(booksItem).getByText("Books"))
    const sciFiItem = await within(dialog).findByRole("treeitem", {
      name: /^Sci-Fi/,
    })

    fireEvent.click(within(sciFiItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    expect(await screen.findByText("You picked 1 location(s)")).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        data_v2: {
          connectorId: synologyDriveConnector.id,
          everything: false,
          items: [getSynologyDriveItemFileId(BOOKS)],
        },
      }),
    )
  })

  it("shows a stored pick inside another pick only inside it, where the user can remove it", async () => {
    renderForm([
      getSynologyDriveItemFileId(BOOKS),
      getSynologyDriveItemFileId(SCI_FI),
    ])

    await connectWithSynologyDrive()
    const booksItem = await findTreeViewItem(/^Books/)

    expect(screen.queryAllByRole("treeitem", { name: /^Sci-Fi/ })).toEqual([])

    fireEvent.click(within(booksItem).getByText("Books"))
    const [sciFiItem, ...otherSciFiItems] = await screen.findAllByRole(
      "treeitem",
      { name: /^Sci-Fi/ },
    )

    expect(otherSciFiItems).toEqual([])
    expect(
      sciFiItem && within(sciFiItem).getByRole("checkbox", { hidden: true }),
    ).toBeTruthy()
  })

  it("shows a location stored twice once, and removes both", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const books = getSynologyDriveItemFileId(BOOKS)
    renderForm([books, books])

    await connectWithSynologyDrive()
    const booksItem = await findTreeViewItem(/^Books/)

    expect(screen.getAllByRole("treeitem", { name: /^Books/ })).toHaveLength(1)
    expect(screen.getByText("You picked 1 location(s)")).toBeTruthy()

    fireEvent.click(within(booksItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the selected locations" }),
    )

    expect(await screen.findByText("You picked 0 location(s)")).toBeTruthy()
  })

  it("shows a pick inside another pick only at the root when Synology Drive refuses to read it", async () => {
    const sciFi = getSynologyDriveItemFileId(SCI_FI)
    renderForm([getSynologyDriveItemFileId(BOOKS), sciFi])

    answerConnectorData()
    serveSynologyDrive(function refuseToReadSciFi(path) {
      return path === `id:${sciFi}` ? UNKNOWN_ERROR : undefined
    })
    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    const booksItem = await findTreeViewItem(/^Books/)

    expect(await findTreeViewItem(/^Not found: /)).toBeTruthy()

    fireEvent.click(within(booksItem).getByText("Books"))

    expect(await findTreeViewItem(/^Emma\.pdf/)).toBeTruthy()
    expect(screen.queryAllByRole("treeitem", { name: /^Sci-Fi/ })).toEqual([])
  })

  it("shows a session error in place of the picks, and reads them again on Connect", async () => {
    answerConnectorData()
    serveSynologyDrive(
      vi.fn<() => number | undefined>().mockReturnValueOnce(SID_NOT_FOUND),
    )
    renderForm([getSynologyDriveItemFileId(BOOKS)])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      await screen.findByText(
        "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/^Not found/)).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })

  it("signs in again on Connect, so that a session that the NAS ended is not used", async () => {
    renderForm([getSynologyDriveItemFileId(BOOKS)])
    await connectWithSynologyDrive()
    await findTreeViewItem(/^Books/)
    cleanup()

    renderForm([getSynologyDriveItemFileId(BOOKS)])
    await connectWithSynologyDrive()

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })

  it("shows Connect again when the NAS ends the session while the tree shows", async () => {
    renderForm([getSynologyDriveItemFileId(BOOKS)])
    await connectWithSynologyDrive()
    const booksItem = await findTreeViewItem(/^Books/)

    serveSynologyDrive()
    fireEvent.click(within(booksItem).getByText("Books"))
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }))
    fireEvent.click(within(await findTreeViewItem(/^Books/)).getByText("Books"))

    expect(await findTreeViewItem(/^Sci-Fi/)).toBeTruthy()
  })

  it("closes the picker and shows Connect when the NAS ends the session while it is open", async () => {
    renderForm()
    await connectWithSynologyDrive()

    serveSynologyDrive()
    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(await within(dialog).findByText("My Drive"))
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }))
    await screen.findByRole("tree")

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("leaves the picker closed when the connector changes while Pick connects", async () => {
    const heldConnection = Promise.withResolvers<{
      data: SynologyDriveConnectorDocType & { password: string }
    }>()
    mocks.extractConnectorData.mockReturnValueOnce(heldConnection.promise)
    serveSynologyDrive()
    renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Select another connector" }),
    )
    heldConnection.resolve({
      data: { ...synologyDriveConnector, password: "nas-password" },
    })
    await connectWithSynologyDrive()

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("clears the picks and the directives when the connector changes", async () => {
    const { onSubmit } = renderForm(
      [getSynologyDriveItemFileId(BOOKS)],
      [storedFor(BOOKS, ["not-shelf"])],
    )

    fireEvent.click(
      screen.getByRole("button", { name: "Select another connector" }),
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    await save(onSubmit)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        data_v2: {
          connectorId: "other-synology-connector",
          everything: true,
          items: [],
        },
        directives: [],
      }),
    )
  })

  it("connects without a click when the master key is remembered", async () => {
    mocks.isMasterKeyRemembered.mockReturnValueOnce(true)
    answerConnectorData()
    serveSynologyDrive()
    renderForm([getSynologyDriveItemFileId(BOOKS)])

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(mocks.extractConnectorData).toHaveBeenCalledTimes(1)
  })

  it("stores a directive under the identity that the API's Synology Drive plugin gives the item", async () => {
    const { onSubmit, toSavedDirectives } = renderForm([
      getSynologyDriveItemFileId(BOOKS),
    ])

    await connectWithSynologyDrive()
    fireEvent.click(within(await findTreeViewItem(/^Books/)).getByText("Books"))
    await findTreeViewItem(/^Sci-Fi/)
    await chooseShelf("Sci-Fi", "Shelf")
    await save(onSubmit)

    expect(toSavedDirectives()).toEqual([storedFor(SCI_FI, ["shelf"])])
  })

  it("shows the stored directives on their items, and keeps those of another connector", async () => {
    const otherConnectorDirective = storedFor(BOOKS, ["ignore"], "other")
    const { onSubmit, toSavedDirectives } = renderForm(
      [getSynologyDriveItemFileId(BOOKS)],
      [otherConnectorDirective, storedFor(BOOKS, ["not-shelf"])],
    )

    await connectWithSynologyDrive()
    const booksItem = await findTreeViewItem(/^Books/)

    expect(ownChipsOf(booksItem)).toEqual(["Not a shelf"])

    fireEvent.click(within(booksItem).getByText("Books"))

    expect(ownChipsOf(await findTreeViewItem(/^Sci-Fi/))).toEqual(["Shelf"])

    await chooseShelf("Books", "Default")
    await save(onSubmit)

    expect(toSavedDirectives()).toEqual([otherConnectorDirective])
  })

  it("keeps the folders the user opened when a directive changes", async () => {
    renderForm([getSynologyDriveItemFileId(BOOKS)])

    await connectWithSynologyDrive()
    const booksItem = await findTreeViewItem(/^Books/)
    fireEvent.click(within(booksItem).getByText("Books"))
    await findTreeViewItem(/^Sci-Fi/)

    await chooseShelf("Sci-Fi", "Not a shelf")

    await waitFor(async function expectSciFiNotAShelf() {
      expect(ownChipsOf(await findTreeViewItem(/^Sci-Fi/))).toEqual([
        "Not a shelf",
      ])
    })
    expect(booksItem.getAttribute("aria-expanded")).toBe("true")
  })

  it("shows a pick that Synology Drive no longer finds, without directives, so that the user can remove it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const kept = getSynologyDriveItemFileId(COMICS)
    const { onSubmit } = renderForm(["999", kept])

    await connectWithSynologyDrive()
    const missingItem = await findTreeViewItem(/^Not found: 999/)
    const comicsItem = await findTreeViewItem(/^Comics/)

    expect(
      within(comicsItem).queryByRole("button", { name: /^Directives of/ }),
    ).toBeTruthy()
    expect(
      within(missingItem).queryByRole("button", { name: /^Directives of/ }),
    ).toBeNull()

    fireEvent.click(within(missingItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the selected locations" }),
    )

    expect(await screen.findByText("You picked 1 location(s)")).toBeTruthy()

    await save(onSubmit)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        data_v2: {
          connectorId: synologyDriveConnector.id,
          everything: false,
          items: [kept],
        },
      }),
    )
  })

  describe("through oboku's server", () => {
    it("shows a pick that Synology Drive no longer finds as Not found", async () => {
      answerProxiedConnectorData()
      serveSynologyDriveThroughOboku()
      renderForm(["999", getSynologyDriveItemFileId(COMICS)])

      fireEvent.click(screen.getByRole("button", { name: "Connect" }))

      expect(await findTreeViewItem(/^Not found: 999/)).toBeTruthy()
      expect(await findTreeViewItem(/^Comics/)).toBeTruthy()
    })

    it("shows a session error in place of the picks, and reads them again on Connect", async () => {
      answerProxiedConnectorData()
      serveSynologyDriveThroughOboku(
        vi.fn<() => number | undefined>().mockReturnValueOnce(SID_NOT_FOUND),
      )
      renderForm([getSynologyDriveItemFileId(BOOKS)])

      fireEvent.click(screen.getByRole("button", { name: "Connect" }))

      expect(
        await screen.findByText(
          "The Synology NAS refused the session, for example because the NAS restarted. Connect again.",
        ),
      ).toBeTruthy()

      fireEvent.click(screen.getByRole("button", { name: "Connect" }))

      expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    })

    it("shows Connect again when the NAS ends the session while the tree shows", async () => {
      answerProxiedConnectorData()
      serveSynologyDriveThroughOboku()
      renderForm([getSynologyDriveItemFileId(BOOKS)])
      fireEvent.click(screen.getByRole("button", { name: "Connect" }))
      const booksItem = await findTreeViewItem(/^Books/)

      serveSynologyDriveThroughOboku()
      fireEvent.click(within(booksItem).getByText("Books"))
      fireEvent.click(await screen.findByRole("button", { name: "Connect" }))
      fireEvent.click(
        within(await findTreeViewItem(/^Books/)).getByText("Books"),
      )

      expect(await findTreeViewItem(/^Sci-Fi/)).toBeTruthy()
    })
  })
})
