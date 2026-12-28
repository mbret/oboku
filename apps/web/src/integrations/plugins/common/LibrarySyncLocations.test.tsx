import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import type { TreeNode } from "../../../common/FileTreeView"
import { CancelError } from "../../../errors/errors.shared"
import { activateLocale } from "../../../i18n/activateLocale"
import { type AppToast, toastsSubject } from "../../../notifications/toasts"
import { LibrarySyncLocations } from "./LibrarySyncLocations"
import type { LocationsTreePlugin } from "./locationsTreePlugin"
import type { LibrarySyncConnection } from "./useLibrarySyncSession"

const mocks = vi.hoisted(function createLibrarySyncLocationsMocks() {
  return {
    readLocation: vi.fn(),
    loadFolder: vi.fn(),
    pick: vi.fn(),
    grantAccess: vi.fn(),
  }
})

type FakeSession = { name: string }

type FakeItem = { name: string }

class SessionEndedError extends Error {}

class TemporaryError extends Error {}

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
  browsing: {
    type: "tree",
    toPickerRoots: ({ name }) => [
      toFolderNode("books"),
      toFolderNode("sciFi"),
      ...(name === "next session" ? [toFolderNode("comics")] : []),
    ],
    loadFolder: mocks.loadFolder,
    toPickedLocation: (id) => ({ id, type: "folder" }),
    toLocations: (picks) => picks.map((pick) => pick.id),
  },
  readLocation: mocks.readLocation,
  toTreeRoots: (_session, locations) =>
    locations.map(function toRoot({ location, item }) {
      return item
        ? toFolderNode(location)
        : { ...toFolderNode(location), label: `Not found: ${location}` }
    }),
  toNodeId: (id) => id,
  isSessionError: (error) => error instanceof SessionEndedError,
  toUserError: (error) => error,
}

const fakeSourcePickerPlugin: LocationsTreePlugin<
  FakeSession,
  string,
  FakeItem
> = {
  ...fakePlugin,
  browsing: {
    type: "source-picker",
    pick: mocks.pick,
    grantAccess: mocks.grantAccess,
  },
}

const createConnection = ({
  canConnectWithoutUser = false,
}: {
  canConnectWithoutUser?: boolean
} = {}): LibrarySyncConnection<FakeSession> => ({
  connect: async () => ({ name: "session" }),
  canConnectWithoutUser: () => canConnectWithoutUser,
})

const renderLocations = (
  locations: string[],
  {
    plugin = fakePlugin,
    connection = createConnection(),
  }: {
    plugin?: LocationsTreePlugin<FakeSession, string, FakeItem>
    connection?: LibrarySyncConnection<FakeSession>
  } = {},
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
  })
  const onLocationsChange = vi.fn<(locations: string[]) => void>()
  const toElement = (locations: string[]) => (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <LibrarySyncLocations
          plugin={plugin}
          connection={connection}
          locations={locations}
          onLocationsChange={onLocationsChange}
          shelfFolders="every-folder"
        />
      </QueryClientProvider>
    </I18nProvider>
  )
  const { rerender } = render(toElement(locations))

  return {
    queryClient,
    onLocationsChange,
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

const openFolder = async (name: RegExp, label: string) => {
  const folderItem = await findTreeViewItem(name)
  fireEvent.click(within(folderItem).getByText(label))

  return folderItem
}

const openPicker = async () => {
  const pickButton = screen.getByRole("button", {
    name: "Pick folders and files",
  })
  await waitFor(function expectPickButtonFree() {
    expect(pickButton.hasAttribute("disabled")).toBe(false)
  })
  fireEvent.click(pickButton)
  await screen.findByRole("dialog")
}

const showTabAgain = () => {
  focusManager.setFocused(false)
  focusManager.setFocused(true)
}

const endSessionWhileBooksLoad = async () => {
  const lateLoad = Promise.withResolvers<TreeNode[]>()
  mocks.loadFolder
    .mockReturnValueOnce(lateLoad.promise)
    .mockRejectedValueOnce(
      new SessionEndedError("The source ended the session."),
    )
  const { queryClient } = renderLocations(["books", "sciFi"])
  await connectToSource()
  await openFolder(/^Books/, "Books")
  await openFolder(/^Sci-Fi/, "Sci-Fi")
  await screen.findByText("The source ended the session.")

  return {
    failLateLoad: () =>
      act(async function failLoadOfBooks() {
        lateLoad.reject(new SessionEndedError("The source ended the session."))
        await vi.waitFor(function expectLateLoadEnded() {
          expect(queryClient.isFetching()).toBe(0)
        })
        await new Promise(function waitForTimersOfLoadEnd(resolve) {
          setTimeout(resolve, 0)
        })
      }),
  }
}

const readFromItems = async (_session: FakeSession, location: string) =>
  ITEMS[location]

describe("LibrarySyncLocations", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  beforeEach(() => {
    mocks.readLocation.mockImplementation(readFromItems)
  })

  afterEach(function resetLocationsTestState() {
    cleanup()
    vi.clearAllMocks()
    focusManager.setFocused(undefined)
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
    expect(screen.getByText("You picked 1 location")).toBeTruthy()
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

  it("reads a location again after a temporary error", async () => {
    mocks.readLocation.mockRejectedValueOnce(new TemporaryError())
    renderLocations(["books"], {
      plugin: {
        ...fakePlugin,
        isTemporaryError: (error) => error instanceof TemporaryError,
      },
    })

    await connectToSource()

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(
      mocks.readLocation.mock.calls.map(([, location]) => location),
    ).toEqual(["books", "books"])
  })

  it("shows a temporary error once 3 more reads of the location fail", async () => {
    mocks.readLocation.mockRejectedValue(
      new TemporaryError("The source is busy."),
    )
    renderLocations(["books"], {
      plugin: {
        ...fakePlugin,
        isTemporaryError: (error) => error instanceof TemporaryError,
      },
    })

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(await screen.findByText("The source is busy.")).toBeTruthy()
    expect(mocks.readLocation).toHaveBeenCalledTimes(4)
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

  it("keeps an open folder and its children when the user picks another location", async () => {
    mocks.loadFolder.mockResolvedValue([
      toFolderNode("sciFi"),
      toFolderNode("emma"),
    ])
    const { setLocations } = renderLocations(["books"])

    await connectToSource()
    const booksItem = await findTreeViewItem(/^Books/)
    fireEvent.click(within(booksItem).getByText("Books"))
    await within(booksItem).findByText("Emma.pdf")
    setLocations(["books", "sciFi"])
    await findTreeViewItem(/^Sci-Fi/)
    const booksItemAfterPick = await findTreeViewItem(/^Books/)

    await waitFor(function expectSciFiOnlyAtTheTop() {
      expect(within(booksItemAfterPick).queryByText("Sci-Fi")).toBeNull()
    })
    expect(booksItemAfterPick.getAttribute("aria-expanded")).toBe("true")
    expect(within(booksItemAfterPick).getByText("Emma.pdf")).toBeTruthy()
  })

  it("shows the error of a folder that fails to load in a toast", async () => {
    const onToast = vi.fn<(toast: AppToast) => void>()
    const subscription = toastsSubject.subscribe(onToast)
    mocks.loadFolder.mockRejectedValue(new Error("The source is down."))
    renderLocations(["books"])
    await connectToSource()

    await openFolder(/^Books/, "Books")

    await waitFor(function expectErrorToast() {
      expect(onToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: "The source is down.",
          severity: "error",
        }),
      )
    })
    expect(screen.getByRole("tree")).toBeTruthy()
    subscription.unsubscribe()
  })

  it("asks to connect again when a folder fails to load because the source ended the session", async () => {
    const onToast = vi.fn<(toast: AppToast) => void>()
    const subscription = toastsSubject.subscribe(onToast)
    mocks.loadFolder.mockRejectedValue(
      new SessionEndedError("The source ended the session."),
    )
    renderLocations(["books"])
    await connectToSource()

    await openFolder(/^Books/, "Books")

    expect(
      await screen.findByText("The source ended the session."),
    ).toBeTruthy()
    expect(screen.queryByRole("tree")).toBeNull()
    expect(onToast).not.toHaveBeenCalled()
    subscription.unsubscribe()

    await connectToSource()

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(screen.queryByText("The source ended the session.")).toBeNull()
  })

  it("asks to connect again when a refresh finds that the source ended the session", async () => {
    mocks.loadFolder
      .mockResolvedValueOnce([toFolderNode("emma")])
      .mockRejectedValue(new SessionEndedError("The source ended the session."))
    renderLocations(["books"])
    await connectToSource()
    await openFolder(/^Books/, "Books")
    await screen.findByText("Emma.pdf")

    showTabAgain()

    expect(
      await screen.findByText("The source ended the session."),
    ).toBeTruthy()
    expect(screen.queryByRole("tree")).toBeNull()
  })

  it("lets the user connect again while the ended session still reads a location", async () => {
    mocks.loadFolder.mockRejectedValueOnce(
      new SessionEndedError("The source ended the session."),
    )
    const { setLocations } = renderLocations(["books"])
    await connectToSource()
    await findTreeViewItem(/^Books/)
    mocks.readLocation.mockReturnValueOnce(new Promise(() => {}))
    setLocations(["books", "emma"])
    await waitFor(function expectReadStarted() {
      expect(mocks.readLocation).toHaveBeenCalledTimes(2)
    })

    await openFolder(/^Books/, "Books")
    await screen.findByText("The source ended the session.")

    expect(
      screen.getByRole("button", { name: "Connect" }).hasAttribute("disabled"),
    ).toBe(false)
  })

  it("does not show the error of an ended session once a later session connected", async () => {
    mocks.loadFolder.mockRejectedValueOnce(
      new SessionEndedError("The source ended the session."),
    )
    const connect = vi
      .fn<LibrarySyncConnection<FakeSession>["connect"]>()
      .mockResolvedValueOnce({ name: "session" })
      .mockResolvedValueOnce({ name: "next session" })
      .mockRejectedValueOnce(new CancelError())
    renderLocations(["books"], {
      connection: { ...createConnection(), connect },
    })
    await connectToSource()
    await openFolder(/^Books/, "Books")
    await screen.findByText("The source ended the session.")
    mocks.readLocation.mockRejectedValueOnce(new Error("The source is down."))
    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    await screen.findByText("The source is down.")

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(await screen.findByText(/^Connect to see the tree/)).toBeTruthy()
    expect(connect).toHaveBeenCalledTimes(3)
    expect(screen.queryByText("The source ended the session.")).toBeNull()
  })

  it("keeps the new session when a load of the last session fails late", async () => {
    const { failLateLoad } = await endSessionWhileBooksLoad()
    await connectToSource()

    await failLateLoad()

    expect(screen.getByRole("tree")).toBeTruthy()
    expect(screen.queryByText("The source ended the session.")).toBeNull()
  })

  it("does not bring an ended session back when a load of an earlier session fails late", async () => {
    const { failLateLoad } = await endSessionWhileBooksLoad()
    mocks.loadFolder.mockRejectedValueOnce(
      new SessionEndedError("The source ended the session again."),
    )
    await connectToSource()
    await openFolder(/^Books/, "Books")
    await screen.findByText("The source ended the session again.")

    await failLateLoad()

    expect(screen.queryByRole("tree")).toBeNull()
    expect(screen.getByText("The source ended the session again.")).toBeTruthy()
  })

  it("keeps the children of an open folder and shows no error when they fail to load again", async () => {
    const onToast = vi.fn<(toast: AppToast) => void>()
    const subscription = toastsSubject.subscribe(onToast)
    mocks.loadFolder
      .mockResolvedValueOnce([toFolderNode("emma")])
      .mockRejectedValue(new Error("The source is down."))
    const { queryClient } = renderLocations(["books"])
    await connectToSource()
    const booksItem = await openFolder(/^Books/, "Books")
    await within(booksItem).findByText("Emma.pdf")

    showTabAgain()

    await waitFor(function expectRefreshFailed() {
      expect(mocks.loadFolder).toHaveBeenCalledTimes(2)
      expect(queryClient.isFetching()).toBe(0)
    })
    expect(within(booksItem).getByText("Emma.pdf")).toBeTruthy()
    expect(onToast).not.toHaveBeenCalled()
    subscription.unsubscribe()
  })

  it("connects on its own when the connection needs nothing from the user", async () => {
    renderLocations(["books"], {
      connection: createConnection({ canConnectWithoutUser: true }),
    })

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
  })

  describe("when the session ends while the picker is open", () => {
    const createConnectionWithReconnect = (
      reconnect: Promise<FakeSession>,
    ): LibrarySyncConnection<FakeSession> => ({
      ...createConnection(),
      connect: vi
        .fn<LibrarySyncConnection<FakeSession>["connect"]>()
        .mockResolvedValueOnce({ name: "session" })
        .mockReturnValueOnce(reconnect),
    })

    const endSessionInPicker = async (connection = createConnection()) => {
      mocks.loadFolder.mockResolvedValueOnce([toFolderNode("emma")])
      const { onLocationsChange } = renderLocations([], { connection })
      await connectToSource()
      await openPicker()
      const picker = within(screen.getByRole("dialog"))
      fireEvent.click(picker.getByText("Books"))
      const emmaItem = await picker.findByRole("treeitem", { name: /^Emma/ })
      fireEvent.click(within(emmaItem).getByRole("checkbox", { hidden: true }))
      mocks.loadFolder.mockRejectedValueOnce(
        new SessionEndedError("The source ended the session."),
      )
      showTabAgain()
      await picker.findByText("The source ended the session.")

      return { picker, onLocationsChange }
    }

    it("lets the user pick what they ticked", async () => {
      const { picker, onLocationsChange } = await endSessionInPicker()

      fireEvent.click(picker.getByRole("button", { name: "Pick" }))

      expect(onLocationsChange).toHaveBeenCalledWith(["emma"])
    })

    it("lets the user connect again in the picker, then pick more with what they ticked", async () => {
      const nextSession = { name: "next session" }
      const { picker, onLocationsChange } = await endSessionInPicker(
        createConnectionWithReconnect(Promise.resolve(nextSession)),
      )
      mocks.loadFolder.mockResolvedValue([toFolderNode("dune")])

      fireEvent.click(picker.getByRole("button", { name: "Connect" }))
      await waitFor(function expectConnected() {
        expect(picker.queryByRole("button", { name: "Connect" })).toBeNull()
      })
      fireEvent.click(picker.getByText("Sci-Fi"))
      const duneItem = await picker.findByRole("treeitem", { name: /^dune/ })
      expect(mocks.loadFolder).toHaveBeenCalledWith(nextSession, "sciFi")
      fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
      fireEvent.click(picker.getByRole("button", { name: "Pick" }))

      expect(onLocationsChange).toHaveBeenCalledWith(["dune", "emma"])
    })

    it("keeps what the user ticked in each session when the session ends twice", async () => {
      const { picker, onLocationsChange } = await endSessionInPicker(
        createConnectionWithReconnect(
          Promise.resolve({ name: "next session" }),
        ),
      )
      fireEvent.click(picker.getByRole("button", { name: "Connect" }))
      const comicsItem = await picker.findByRole("treeitem", {
        name: /^comics/,
      })
      fireEvent.click(
        within(comicsItem).getByRole("checkbox", { hidden: true }),
      )
      mocks.loadFolder.mockRejectedValueOnce(
        new SessionEndedError("The source ended the session again."),
      )

      showTabAgain()
      await picker.findByText("The source ended the session again.")
      fireEvent.click(picker.getByRole("button", { name: "Pick" }))

      expect(onLocationsChange).toHaveBeenCalledWith(["comics", "emma"])
    })

    it("still says why it is disconnected when the user cancels the sign-in", async () => {
      const signIn = Promise.withResolvers<FakeSession>()
      const { picker } = await endSessionInPicker(
        createConnectionWithReconnect(signIn.promise),
      )
      const connectButton = picker.getByRole("button", { name: "Connect" })
      fireEvent.click(connectButton)
      await waitFor(function expectConnecting() {
        expect(connectButton.hasAttribute("disabled")).toBe(true)
      })
      expect(picker.getByText("The source ended the session.")).toBeTruthy()

      signIn.reject(new CancelError())

      await waitFor(function expectConnectOffered() {
        expect(connectButton.hasAttribute("disabled")).toBe(false)
      })
      expect(picker.getByText("The source ended the session.")).toBeTruthy()
    })

    it("stays closed when the user closes it before the source connects again", async () => {
      const signIn = Promise.withResolvers<FakeSession>()
      const { picker } = await endSessionInPicker(
        createConnectionWithReconnect(signIn.promise),
      )
      fireEvent.click(picker.getByRole("button", { name: "Connect" }))
      fireEvent.click(picker.getByRole("button", { name: "Cancel" }))

      signIn.resolve({ name: "session" })

      await screen.findByRole("tree")
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })

  describe("with the picker of the source", () => {
    it("adds the picks of the source to the locations, once each", async () => {
      mocks.pick.mockResolvedValue(["books", "emma"])
      const { onLocationsChange } = renderLocations(["books"], {
        plugin: fakeSourcePickerPlugin,
      })

      fireEvent.click(
        screen.getByRole("button", { name: "Pick folders and files" }),
      )

      await waitFor(function expectPicksAdded() {
        expect(onLocationsChange).toHaveBeenCalledWith(["books", "emma"])
      })
      expect(mocks.pick).toHaveBeenCalledWith({ name: "session" })
    })

    it("shows a folder without locations inside it with no expand arrow", async () => {
      renderLocations(["books"], { plugin: fakeSourcePickerPlugin })

      await connectToSource()
      const booksItem = await findTreeViewItem(/^Books/)

      expect(booksItem.hasAttribute("aria-expanded")).toBe(false)
      expect(within(booksItem).queryAllByRole("treeitem")).toHaveLength(0)
    })

    it("asks for access to the locations that the source does not find, then reads them again", async () => {
      const grantedItems: Record<string, FakeItem> = {}
      mocks.readLocation.mockImplementation(
        async function readFromItemsOrGranted(_session, location: string) {
          return ITEMS[location] ?? grantedItems[location]
        },
      )
      mocks.grantAccess.mockImplementation(async function grantAccess() {
        grantedItems.gone = { name: "Gone" }
      })
      renderLocations(["books", "gone"], { plugin: fakeSourcePickerPlugin })

      await connectToSource()
      await findTreeViewItem(/^Not found: gone/)
      fireEvent.click(screen.getByRole("button", { name: "Grant" }))

      expect(await findTreeViewItem(/^gone/)).toBeTruthy()
      expect(mocks.grantAccess).toHaveBeenCalledWith({ name: "session" }, [
        "gone",
      ])
      expect(screen.queryByRole("button", { name: "Grant" })).toBeNull()
      expect(
        mocks.readLocation.mock.calls.map(([, location]) => location),
      ).toEqual(["books", "gone", "gone"])
    })

    it("shows that the picker of the source is open on the pick button", async () => {
      const picked = Promise.withResolvers<string[]>()
      mocks.pick.mockReturnValue(picked.promise)
      renderLocations([], { plugin: fakeSourcePickerPlugin })
      await connectToSource()
      const pickButton = screen.getByRole("button", {
        name: "Pick folders and files",
      })

      fireEvent.click(pickButton)

      await waitFor(function expectPickerOpened() {
        expect(mocks.pick).toHaveBeenCalled()
      })
      await waitFor(function expectPickButtonBusy() {
        expect(pickButton.hasAttribute("disabled")).toBe(true)
      })
      picked.resolve([])
      await waitFor(function expectPickButtonFree() {
        expect(pickButton.hasAttribute("disabled")).toBe(false)
      })
    })

    it("shows no error when the user cancels the picker", async () => {
      const onToast = vi.fn<(toast: AppToast) => void>()
      const subscription = toastsSubject.subscribe(onToast)
      mocks.pick.mockRejectedValue(new CancelError())
      const { onLocationsChange } = renderLocations([], {
        plugin: fakeSourcePickerPlugin,
      })

      fireEvent.click(
        screen.getByRole("button", { name: "Pick folders and files" }),
      )

      await waitFor(function expectPickerCalled() {
        expect(mocks.pick).toHaveBeenCalled()
      })
      expect(onToast).not.toHaveBeenCalled()
      expect(onLocationsChange).not.toHaveBeenCalled()
      subscription.unsubscribe()
    })
  })
})
