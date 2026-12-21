import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import type {
  KoofrConnectorDocType,
  KoofrLibrarySyncDocType,
  KoofrLibrarySyncLocation,
  StoredDirectives,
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
import { userEvent } from "vitest/browser"

const mocks = vi.hoisted(function createLibrarySyncFormMocks() {
  return {
    extractConnectorData: vi.fn(),
    isMasterKeyRemembered: vi.fn(() => false),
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
    ConnectorSelector: function FakeConnectorSelector({
      onChange,
    }: {
      onChange: (event: { target: { value: string } }) => void
    }) {
      return (
        <button
          type="button"
          onClick={function selectOtherConnector() {
            onChange({ target: { value: "other-koofr-connector" } })
          }}
        >
          Select another connector
        </button>
      )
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

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const koofrConnector: KoofrConnectorDocType = {
  id: "koofr-connector",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

const toFile = (name: string, type: "file" | "dir", contentType = "") => ({
  name,
  type,
  modified: 0,
  size: 0,
  contentType,
  tags: {},
})

const FILES_BY_PATH: Record<string, unknown[]> = {
  "/": [
    toFile("Books", "dir"),
    toFile("Comics", "dir"),
    toFile("Drafts [oboku~ignore]", "dir"),
  ],
  "/Books": [
    toFile("Sci-Fi", "dir"),
    toFile("Manga [oboku~not-shelf]", "dir"),
    toFile("Emma.pdf", "file", "application/pdf"),
  ],
  "/Books/Sci-Fi": [toFile("Dune.epub", "file", "application/epub+zip")],
}

const serveKoofr = () =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveKoofrRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))

      if (url.pathname === "/api/v2.1/places") {
        return Response.json({
          places: [{ id: MOUNT_ID, name: "Koofr", isPrimary: true }],
        })
      }

      return Response.json({
        files: FILES_BY_PATH[url.searchParams.get("path") ?? ""] ?? [],
      })
    })

const storedAt = (
  filePath: string,
  directives: string[],
  connectorId = koofrConnector.id,
): StoredDirectives => ({
  target: { connectorId, mountId: MOUNT_ID, filePath },
  directives,
})

const renderForm = (
  items: ReadonlyArray<KoofrLibrarySyncLocation> = [],
  directives: ReadonlyArray<StoredDirectives> = [],
  { isNewLibrarySync = false }: { isNewLibrarySync?: boolean } = {},
) => {
  const onSubmit = vi.fn()
  const storedLibrarySync: KoofrLibrarySyncDocType = {
    _id: "library-sync",
    _rev: "1-library-sync",
    rxdbMeta: { lwt: 0 },
    rx_model: "datasource",
    type: "koofr",
    createdAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: null,
    lastSyncedAt: null,
    syncStatus: null,
    data_v2: { connectorId: koofrConnector.id, items },
    directives,
  }

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <LibrarySyncForm
          librarySync={isNewLibrarySync ? undefined : storedLibrarySync}
          onSubmit={onSubmit}
          submitLabel="Save"
        />
      </QueryClientProvider>
    </I18nProvider>,
  )
  const toSavedDirectives = () => onSubmit.mock.lastCall?.[0]?.directives

  return { onSubmit, toSavedDirectives }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("LibrarySyncForm (Koofr)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it("saves Everything without a pick", async () => {
    const { onSubmit } = renderForm()

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          data_v2: {
            connectorId: koofrConnector.id,
            everything: true,
            items: [],
          },
        }),
      )
    })
  })

  it("keeps the picks under Everything, so that they come back when it is unchecked", async () => {
    const pick: KoofrLibrarySyncLocation = {
      mountId: MOUNT_ID,
      path: "/Books",
      type: "folder",
    }
    const { onSubmit } = renderForm([pick])

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))

    expect(screen.queryByText("You picked 1 location(s)")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          data_v2: {
            connectorId: koofrConnector.id,
            everything: true,
            items: [pick],
          },
        }),
      )
    })

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))

    expect(screen.getByText("You picked 1 location(s)")).toBeTruthy()
  })

  it("keeps the stored directives when only the picks change", async () => {
    const { onSubmit } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [storedAt("/Books", ["not-shelf"])],
    )

    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(onSubmit.mock.lastCall?.[0]?.directives).toEqual([
      storedAt("/Books", ["not-shelf"]),
    ])
  })

  it("asks to connect before it shows the tree view", async () => {
    renderForm()

    expect(mocks.extractConnectorData).not.toHaveBeenCalled()

    const hint = screen.getByText(
      "Connect to see the tree of what this sync covers, and to pick folders and files.",
    )

    expect(hint).toBeTruthy()

    await connectWithKoofr()

    expect(
      screen.queryByText(
        "Connect to see the tree of what this sync covers, and to pick folders and files.",
      ),
    ).toBeNull()
  })

  it("asks to check the app password when Koofr refuses it", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "wrong-app-password" },
    })
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 401 }),
    )
    renderForm()

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    expect(
      await screen.findByText(
        "Koofr refused the app password. Check the email and app password of the connector.",
      ),
    ).toBeTruthy()
  })

  it("leaves the picker closed when the connector changes while Pick connects", async () => {
    const heldConnection = Promise.withResolvers<{
      data: KoofrConnectorDocType & { password: string }
    }>()
    mocks.extractConnectorData.mockReturnValueOnce(heldConnection.promise)
    serveKoofr()
    renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Select another connector" }),
    )
    heldConnection.resolve({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    await connectWithKoofr()

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("connects without a click when the app password is remembered", async () => {
    mocks.isMasterKeyRemembered.mockReturnValueOnce(true)
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr()
    renderForm([{ mountId: MOUNT_ID, path: "/Books", type: "folder" }])

    expect(await findTreeViewItem(/^Books/)).toBeTruthy()
    expect(mocks.extractConnectorData).toHaveBeenCalledTimes(1)
  })

  it("asks for a pick or Everything only once the user saves", async () => {
    renderForm()

    await userEvent.click(
      screen.getByRole("button", { name: "Select another connector" }),
    )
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

  it("connects on Pick, then saves the picks and shows them under their place, as the library will hold them", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr()
    const { onSubmit } = renderForm()

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )

    const dialog = await screen.findByRole("dialog")
    fireEvent.click(await within(dialog).findByText("Koofr"))
    fireEvent.click(await within(dialog).findByText("Books"))
    const sciFiItem = (
      await within(dialog).findAllByRole("treeitem", { name: /Sci-Fi/ })
    ).at(-1)

    if (!sciFiItem) throw new Error("Sci-Fi is not in the picker")

    fireEvent.click(within(sciFiItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    await waitFor(function waitForPickerClosed() {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    const [placeItem] = await screen.findAllByRole("treeitem", {
      name: /^Koofr/,
    })

    if (!placeItem) throw new Error("Koofr is not in the tree view")

    expect(within(placeItem).getAllByText("Shelf")).toHaveLength(1)
    expect(within(placeItem).getByText("Books")).toBeTruthy()
    expect(within(placeItem).getByText("Sci-Fi")).toBeTruthy()
    expect(await screen.findByText("You picked 1 location(s)")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          data_v2: {
            connectorId: koofrConnector.id,
            everything: false,
            items: [
              { mountId: MOUNT_ID, path: "/Books/Sci-Fi", type: "folder" },
            ],
          },
        }),
      )
    })
  })

  it("keeps the stored picks that the picker never loads, and shows the picks it ignores", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr()
    const storedPick: KoofrLibrarySyncLocation = {
      mountId: MOUNT_ID,
      path: "/Books/Sci-Fi",
      type: "folder",
    }
    const { onSubmit } = renderForm([storedPick])

    fireEvent.click(
      screen.getByRole("button", { name: "Pick folders and files" }),
    )

    const dialog = await screen.findByRole("dialog")
    fireEvent.click(await within(dialog).findByText("Koofr"))
    for (const name of ["Comics", "Drafts [oboku~ignore]"]) {
      const item = (
        await within(dialog).findAllByRole("treeitem", {
          name: new RegExp(`^${name.replace(/[[\]]/g, "\\$&")}`),
        })
      ).at(-1)

      if (!item) throw new Error(`${name} is not in the picker`)

      fireEvent.click(within(item).getByRole("checkbox", { hidden: true }))
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick" }))

    await waitFor(function waitForPickerClosed() {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    const [draftsItem] = await screen.findAllByRole("treeitem", {
      name: /^Drafts/,
    })

    if (!draftsItem) throw new Error("Drafts is not in the tree view")

    expect(within(draftsItem).getByText("Ignored")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    const savedItems = onSubmit.mock.lastCall?.[0]?.data_v2?.items

    expect(savedItems).toHaveLength(3)
    expect(savedItems).toEqual(
      expect.arrayContaining([
        storedPick,
        { mountId: MOUNT_ID, path: "/Comics", type: "folder" },
        { mountId: MOUNT_ID, path: "/Drafts [oboku~ignore]", type: "folder" },
      ]),
    )
  })

  it("removes the picks ticked in the tree view", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr()
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const kept: KoofrLibrarySyncLocation = {
      mountId: MOUNT_ID,
      path: "/Books/Sci-Fi",
      type: "folder",
    }
    const { onSubmit } = renderForm([
      kept,
      { mountId: MOUNT_ID, path: "/Comics", type: "folder" },
    ])

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    const [comicsItem] = await screen.findAllByRole("treeitem", {
      name: /^Comics/,
    })

    if (!comicsItem) throw new Error("Comics is not in the tree view")

    fireEvent.click(within(comicsItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the selected locations" }),
    )

    expect(await screen.findByText("You picked 1 location(s)")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          data_v2: {
            connectorId: koofrConnector.id,
            everything: false,
            items: [kept],
          },
        }),
      )
    })
  })

  const connectWithKoofr = async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr()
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

  const openDirectivesOf = async (itemName: string) => {
    fireEvent.click(
      screen.getByRole("button", { name: `Directives of ${itemName}` }),
    )

    return screen.findByRole("dialog", { name: `Directives of ${itemName}` })
  }

  const applyDirectives = (dialog: HTMLElement) => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }))
  }

  const chooseShelf = async (
    folderName: string,
    choice: "Default" | "Shelf" | "Not a shelf",
  ) => {
    const dialog = await openDirectivesOf(folderName)

    fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Shelf" }))
    fireEvent.click(await screen.findByRole("option", { name: choice }))
    applyDirectives(dialog)
  }

  it("marks a folder as not a shelf, so that the folders inside it become shelves", async () => {
    const { onSubmit, toSavedDirectives } = renderForm([
      { mountId: MOUNT_ID, path: "/Books", type: "folder" },
    ])

    await connectWithKoofr()
    const placeItem = await findTreeViewItem(/^Koofr/)

    expect(ownChipsOf(placeItem)).toEqual(["Shelf"])

    await chooseShelf("Koofr", "Not a shelf")

    await waitFor(function expectPlaceNotAShelf() {
      expect(ownChipsOf(placeItem)).toEqual(["Not a shelf"])
    })
    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(toSavedDirectives()).toEqual([storedAt("/", ["not-shelf"])])
  })

  it("makes a shelf of every folder in a new library sync, and saves it", async () => {
    const { onSubmit } = renderForm([], [], { isNewLibrarySync: true })

    fireEvent.click(
      screen.getByRole("button", { name: "Select another connector" }),
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Everything" }))
    await connectWithKoofr()
    fireEvent.click(within(await findTreeViewItem(/^Koofr/)).getByText("Koofr"))

    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual(["Shelf"])

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ shelfFolders: "every-folder" }),
      )
    })
  })

  it("makes a shelf of the top folders only in a library sync saved without the option", async () => {
    const { onSubmit } = renderForm([
      { mountId: MOUNT_ID, path: "/Books", type: "folder" },
    ])

    await connectWithKoofr()

    expect(ownChipsOf(await findTreeViewItem(/^Books/))).toEqual([])

    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ shelfFolders: "top-folders" }),
      )
    })
  })

  it("locks Not a shelf on a folder whose name holds the not-shelf directive", async () => {
    renderForm([{ mountId: MOUNT_ID, path: "/Books", type: "folder" }])

    await connectWithKoofr()
    fireEvent.click(within(await findTreeViewItem(/^Books/)).getByText("Books"))
    const mangaItem = await findTreeViewItem(/^Manga/)

    expect(within(mangaItem).getByTestId("LockRoundedIcon")).toBeTruthy()
    expect(ownChipsOf(mangaItem)).toEqual(["Not a shelf"])

    const dialog = await openDirectivesOf("Manga [oboku~not-shelf]")
    const shelfField = within(dialog).getByRole("combobox", { name: "Shelf" })

    expect(shelfField.textContent).toBe("Not a shelf")
    expect(shelfField.getAttribute("aria-disabled")).toBe("true")
  })

  it("unsets a Not a shelf stored under its former name, no_collection", async () => {
    const { onSubmit, toSavedDirectives } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [storedAt("/Books", ["no_collection"])],
    )

    await connectWithKoofr()
    await chooseShelf("Books", "Default")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(toSavedDirectives()).toEqual([])
  })

  it("keeps the stored directives outside the picks and of another connector when another one changes", async () => {
    const outsideDirective = storedAt("/Comics", ["not-shelf"])
    const otherConnectorDirective = storedAt("/Books", ["ignore"], "other")
    const { onSubmit, toSavedDirectives } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [outsideDirective, otherConnectorDirective],
    )

    await connectWithKoofr()
    await chooseShelf("Books", "Not a shelf")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(toSavedDirectives()).toEqual([
      otherConnectorDirective,
      outsideDirective,
      storedAt("/Books", ["not-shelf"]),
    ])
  })

  it("finds a stored directive after its folder was renamed by case only, and removes it", async () => {
    const placeDirective = storedAt("/", ["not-shelf"])
    const { onSubmit, toSavedDirectives } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [placeDirective, storedAt("/Books/sci-fi", ["not-shelf"])],
    )

    await connectWithKoofr()
    fireEvent.click(within(await findTreeViewItem(/^Books/)).getByText("Books"))

    expect(ownChipsOf(await findTreeViewItem(/^Sci-Fi/))).toEqual([
      "Not a shelf",
    ])

    await chooseShelf("Sci-Fi", "Default")
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(toSavedDirectives()).toEqual([placeDirective])
  })

  it("leaves the folder closed when its directives change", async () => {
    renderForm([{ mountId: MOUNT_ID, path: "/Books", type: "folder" }])

    await connectWithKoofr()
    const booksItem = await findTreeViewItem(/^Books/)

    await chooseShelf("Books", "Not a shelf")

    await waitFor(function expectNotAShelf() {
      expect(ownChipsOf(booksItem)).toEqual(["Not a shelf"])
    })
    expect(booksItem.getAttribute("aria-expanded")).toBe("false")
  })

  it("keeps the folders the user opened when a directive changes", async () => {
    renderForm([{ mountId: MOUNT_ID, path: "/Books", type: "folder" }])

    await connectWithKoofr()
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

  it("opens the directives of a folder with the Enter key", async () => {
    renderForm([{ mountId: MOUNT_ID, path: "/Books", type: "folder" }])

    await connectWithKoofr()
    screen.getByRole("button", { name: "Directives of Books" }).focus()
    await userEvent.keyboard("{Enter}")

    expect(
      await screen.findByRole("dialog", { name: "Directives of Books" }),
    ).toBeTruthy()
  })

  it("ignores a file, which has no other directive to set", async () => {
    const { onSubmit, toSavedDirectives } = renderForm([
      { mountId: MOUNT_ID, path: "/Books", type: "folder" },
    ])

    await connectWithKoofr()
    fireEvent.click(within(await findTreeViewItem(/^Books/)).getByText("Books"))
    const fileItem = await findTreeViewItem(/^Emma\.pdf/)

    const dialog = await openDirectivesOf("Emma.pdf")

    expect(within(dialog).queryAllByRole("textbox")).toEqual([])
    expect(within(dialog).queryAllByRole("combobox")).toEqual([])
    expect(within(dialog).getAllByRole("switch")).toHaveLength(1)

    fireEvent.click(within(dialog).getByRole("switch", { name: "Ignore" }))
    applyDirectives(dialog)

    await waitFor(function expectIgnored() {
      expect(ownChipsOf(fileItem)).toEqual(["Ignored"])
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalled()
    })
    expect(toSavedDirectives()).toEqual([
      storedAt("/Books/Emma.pdf", ["ignore"]),
    ])
  })

  it("lets the user stop ignoring an item that the library sync ignores", async () => {
    const { onSubmit, toSavedDirectives } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [storedAt("/Books", ["ignore"])],
    )

    await connectWithKoofr()
    const booksItem = await findTreeViewItem(/^Books/)

    expect(ownChipsOf(booksItem)).toEqual(["Ignored"])

    const dialog = await openDirectivesOf("Books")

    fireEvent.click(within(dialog).getByRole("switch", { name: "Ignore" }))
    applyDirectives(dialog)

    await waitFor(function expectNoLongerIgnored() {
      expect(ownChipsOf(booksItem)).toEqual([])
    })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalled()
    })
    expect(toSavedDirectives()).toEqual([])
  })

  it("keeps the stored directives that the dialog does not show", async () => {
    const { onSubmit, toSavedDirectives } = renderForm(
      [{ mountId: MOUNT_ID, path: "/Books", type: "folder" }],
      [storedAt("/Books", ["tags~manga"])],
    )

    await connectWithKoofr()
    const dialog = await openDirectivesOf("Books")

    expect(within(dialog).queryAllByRole("textbox")).toEqual([])

    fireEvent.click(within(dialog).getByRole("switch", { name: "Ignore" }))
    applyDirectives(dialog)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(function expectSubmitted() {
      expect(onSubmit).toHaveBeenCalled()
    })
    expect(toSavedDirectives()).toEqual([
      storedAt("/Books", ["ignore", "tags~manga"]),
    ])
  })
})
