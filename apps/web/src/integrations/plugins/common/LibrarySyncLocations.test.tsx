import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { TreeNode } from "../../../common/FileTreeView"
import { type AppToast, toastsSubject } from "../../../notifications/toasts"
import { LibrarySyncLocations } from "./LibrarySyncLocations"
import type { LocationsTreePlugin } from "./locationsTreePlugin"

const mocks = vi.hoisted(function createLibrarySyncLocationsMocks() {
  return {
    isMasterKeyRemembered: vi.fn(() => false),
    readLocation: vi.fn(),
    loadFolder: vi.fn(),
  }
})

vi.mock(
  "../../../auth/AuthorizeActionDialog",
  async function mockAuthorizeActionDialog(importOriginal) {
    return {
      ...(await importOriginal<
        typeof import("../../../auth/AuthorizeActionDialog")
      >()),
      isMasterKeyRemembered: mocks.isMasterKeyRemembered,
    }
  },
)

type FakeSession = { connectorId: string }

type FakeItem = { name: string }

class SessionEndedError extends Error {}

const ITEMS: Record<string, FakeItem> = {
  books: { name: "Books" },
  sciFi: { name: "Sci-Fi" },
  emma: { name: "Emma.pdf" },
}

const toFolderNode = (id: string): TreeNode => ({
  id,
  label: ITEMS[id]?.name ?? id,
  type: "folder",
  children: [],
})

/** Each location is a root, so that the tree also shows a pick inside another pick at the top. */
const fakePlugin: LocationsTreePlugin<FakeSession, string, FakeItem> = {
  toPickerRoots: () => [],
  loadFolder: mocks.loadFolder,
  readLocation: mocks.readLocation,
  toTreeRoots: (_session, locations) =>
    locations.map(function toRoot({ location, item }) {
      return item
        ? toFolderNode(location)
        : { ...toFolderNode(location), label: `Not found: ${location}` }
    }),
  toNodeId: (id) => id,
  toPickedLocation: (id) => ({ id, type: "folder" }),
  toLocations: (picks) => picks.map((pick) => pick.id),
  isSessionError: (error) => error instanceof SessionEndedError,
  toUserError: (error) => error,
}

const connect = async (connectorId: string): Promise<FakeSession> => ({
  connectorId,
})

const renderLocations = (locations: string[]) => {
  const queryClient = new QueryClient()
  const toElement = (locations: string[]) => (
    <QueryClientProvider client={queryClient}>
      <LibrarySyncLocations
        plugin={fakePlugin}
        connect={connect}
        connectorId="connector"
        locations={locations}
        onLocationsChange={vi.fn()}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(toElement(locations))

  return {
    setLocations: (locations: string[]) => rerender(toElement(locations)),
  }
}

const connectToSource = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  await screen.findByRole("tree")
}

const findTreeViewItem = async (name: RegExp) => {
  const [item] = await screen.findAllByRole("treeitem", { name })

  if (!item) throw new Error(`${name} is not in the tree view`)

  return item
}

const readFromItems = async (_session: FakeSession, location: string) =>
  ITEMS[location]

describe("LibrarySyncLocations", () => {
  beforeEach(() => {
    mocks.readLocation.mockImplementation(readFromItems)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("reads each location once per session, so that an edit reads only the new one", async () => {
    const { setLocations } = renderLocations(["books"])

    await connectToSource()
    await findTreeViewItem(/^Books/)
    setLocations(["books", "emma"])
    await findTreeViewItem(/^Emma\.pdf/)

    expect(
      mocks.readLocation.mock.calls.map(([, location]) => location),
    ).toEqual(["books", "emma"])
  })

  it("shows a location stored twice once, and counts it once", async () => {
    renderLocations(["books", "books"])

    await connectToSource()

    expect(await screen.findAllByRole("treeitem")).toHaveLength(1)
    expect(screen.getByText("You picked 1 location(s)")).toBeTruthy()
  })

  it("shows a location that the source does not find, so that the user can remove it", async () => {
    renderLocations(["gone"])

    await connectToSource()

    expect(await findTreeViewItem(/^Not found: gone/)).toBeTruthy()
  })

  it("shows a failed read in place of the tree, and reads again on Connect", async () => {
    mocks.readLocation.mockRejectedValueOnce(new Error("The source is down."))
    renderLocations(["books"])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(await screen.findByText("The source is down.")).toBeTruthy()
    expect(screen.queryByRole("tree")).toBeNull()

    await connectToSource()

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })

  it("leaves a location out of the folder that holds it, since the location shows at the top", async () => {
    mocks.loadFolder.mockResolvedValue([
      toFolderNode("sciFi"),
      toFolderNode("emma"),
    ])
    renderLocations(["books", "sciFi"])

    await connectToSource()
    const booksItem = await findTreeViewItem(/^Books/)
    fireEvent.click(within(booksItem).getByText("Books"))

    expect(await within(booksItem).findByText("Emma.pdf")).toBeTruthy()
    expect(within(booksItem).queryByText("Sci-Fi")).toBeNull()
  })

  it("shows the error of a folder that fails to load, and asks to connect again when the source ended the session", async () => {
    const onToast = vi.fn<(toast: AppToast) => void>()
    const subscription = toastsSubject.subscribe(onToast)
    mocks.loadFolder.mockRejectedValue(
      new SessionEndedError("The source ended the session."),
    )
    renderLocations(["books"])

    await connectToSource()
    const booksItem = await findTreeViewItem(/^Books/)
    fireEvent.click(within(booksItem).getByText("Books"))

    await waitFor(function expectConnectAgain() {
      expect(screen.queryByRole("tree")).toBeNull()
    })
    expect(onToast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "The source ended the session.",
        severity: "error",
      }),
    )
    subscription.unsubscribe()

    await connectToSource()

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })
})
