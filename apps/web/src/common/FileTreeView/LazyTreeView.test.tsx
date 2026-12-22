import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { type ChildrenLoader, LazyTreeView, useLazyTree } from "./LazyTreeView"
import type { TreeNode } from "./types"

const toFolder = (id: string, label: string): TreeNode => ({
  id,
  label,
  type: "folder",
  children: [],
})

const toFile = (id: string, label: string): TreeNode => ({
  id,
  label,
  type: "file",
  children: [],
})

const NO_ITEM_IDS: string[] = []

const TEN_MINUTES = 10 * 60_000

const CHILDREN_BY_FOLDER_ID: Record<string, TreeNode[]> = {
  books: [toFile("dune", "Dune.epub"), toFolder("saga", "Saga")],
  saga: [toFile("foundation", "Foundation.epub")],
  comics: [toFile("watchmen", "Watchmen.cbz")],
}

const BOOKS_WITH_EMMA = [
  ...(CHILDREN_BY_FOLDER_ID.books ?? []),
  toFile("emma", "Emma.epub"),
]

async function loadFromLibrary(folderId: string): Promise<TreeNode[]> {
  return CHILDREN_BY_FOLDER_ID[folderId] ?? []
}

const createChildrenLoader = () => ({
  load: vi.fn<ChildrenLoader["load"]>(loadFromLibrary),
  onError: vi.fn<ChildrenLoader["onError"]>(),
})

function LazyTreeOf({
  items,
  childrenLoader,
}: {
  items: TreeNode[]
  childrenLoader: ChildrenLoader
}) {
  const tree = useLazyTree({ items, childrenLoader })

  return <LazyTreeView tree={tree} selectedItems={NO_ITEM_IDS} />
}

const createAppQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })

const toQueryClientWrapper = (queryClient: QueryClient) =>
  function QueryClientOfTest({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  }

const renderTree = (element: ReactNode) => {
  const queryClient = createAppQueryClient()

  return {
    queryClient,
    ...render(element, { wrapper: toQueryClientWrapper(queryClient) }),
  }
}

const findTreeItem = (name: RegExp) => screen.findByRole("treeitem", { name })

const clickFolder = async (label: string) => {
  const folderItem = await findTreeItem(new RegExp(`^${label}`))
  fireEvent.click(within(folderItem).getByText(label))
}

const expectFolderExpanded = async (label: string, isExpanded: boolean) => {
  await waitFor(async function expectExpandedState() {
    expect(
      (await findTreeItem(new RegExp(`^${label}`))).getAttribute(
        "aria-expanded",
      ),
    ).toBe(String(isExpanded))
  })
}

const showTabAgain = () => {
  focusManager.setFocused(false)
  focusManager.setFocused(true)
}

afterEach(function resetTreeTestState() {
  cleanup()
  focusManager.setFocused(undefined)
  onlineManager.setOnline(true)
  vi.useRealTimers()
})

describe("LazyTreeView", () => {
  it("keeps an open folder and its children when its items change", async () => {
    const childrenLoader = createChildrenLoader()
    const { rerender } = renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)

    rerender(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("comics", "Comics")]}
        childrenLoader={childrenLoader}
      />,
    )

    expect(await findTreeItem(/^Comics/)).toBeTruthy()
    await expectFolderExpanded("Books", true)
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
  })

  it("removes an item that leaves its items", async () => {
    const childrenLoader = createChildrenLoader()
    const { rerender } = renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await findTreeItem(/^Books/)

    rerender(
      <LazyTreeOf
        items={[toFolder("comics", "Comics")]}
        childrenLoader={childrenLoader}
      />,
    )

    await findTreeItem(/^Comics/)
    expect(screen.queryByRole("treeitem", { name: /^Books/ })).toBeNull()
  })

  it("shows a loaded child that joins its items only at the top", async () => {
    const childrenLoader = createChildrenLoader()
    const { rerender } = renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Saga/)

    rerender(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("saga", "Saga")]}
        childrenLoader={childrenLoader}
      />,
    )

    await waitFor(function expectSagaOnlyAtTheTop() {
      expect(
        within(screen.getByRole("treeitem", { name: /^Books/ })).queryByText(
          "Saga",
        ),
      ).toBeNull()
    })
    expect(screen.getAllByRole("treeitem", { name: /^Saga/ })).toHaveLength(1)
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
  })

  it("reports and closes a folder that fails to load, and loads it again when the user opens it again", async () => {
    const offlineError = new Error("The source is offline.")
    const childrenLoader = createChildrenLoader()
    childrenLoader.load.mockRejectedValueOnce(offlineError)
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )

    await clickFolder("Books")
    await waitFor(function expectLoadReported() {
      expect(childrenLoader.onError).toHaveBeenCalledWith(offlineError)
    })
    await expectFolderExpanded("Books", false)
    await clickFolder("Books")

    expect(await findTreeItem(/^Dune/)).toBeTruthy()
    expect(childrenLoader.load).toHaveBeenCalledTimes(2)
    expect(childrenLoader.onError).toHaveBeenCalledTimes(1)
  })

  it("does not refresh a folder that failed to load", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("comics", "Comics")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Comics")
    await findTreeItem(/^Watchmen/)
    childrenLoader.load.mockRejectedValueOnce(
      new Error("The source is offline."),
    )
    await clickFolder("Books")
    await waitFor(function expectLoadReported() {
      expect(childrenLoader.onError).toHaveBeenCalledTimes(1)
    })
    await expectFolderExpanded("Books", false)
    childrenLoader.load.mockClear()

    showTabAgain()

    await waitFor(function expectComicsLoadedAgain() {
      expect(childrenLoader.load).toHaveBeenCalledWith("comics")
    })
    expect(childrenLoader.load.mock.calls).toEqual([["comics"]])
  })

  it("keeps the last children of a loaded folder that fails to load when the user opens it again, and reports nothing", async () => {
    const childrenLoader = createChildrenLoader()
    const { queryClient } = renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)
    await clickFolder("Books")
    await expectFolderExpanded("Books", false)
    childrenLoader.load.mockRejectedValueOnce(
      new Error("The source is offline."),
    )

    await clickFolder("Books")

    await waitFor(function expectReloadFailed() {
      expect(childrenLoader.load).toHaveBeenCalledTimes(2)
      expect(queryClient.isFetching()).toBe(0)
    })
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
    expect(childrenLoader.onError).not.toHaveBeenCalled()
  })

  it("loads the children of an open folder again when the tab shows again", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)
    childrenLoader.load.mockResolvedValue(BOOKS_WITH_EMMA)

    showTabAgain()

    expect(await findTreeItem(/^Emma/)).toBeTruthy()
  })

  it("loads the children of an open folder again when the network comes back", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)
    childrenLoader.load.mockResolvedValue(BOOKS_WITH_EMMA)

    onlineManager.setOnline(false)
    onlineManager.setOnline(true)

    expect(await findTreeItem(/^Emma/)).toBeTruthy()
  })

  it("does not load the children of an open folder again while the tab stays shown", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await vi.waitFor(function expectBooksLoaded() {
      expect(screen.getByRole("treeitem", { name: /^Dune/ })).toBeTruthy()
    })

    await vi.advanceTimersByTimeAsync(TEN_MINUTES)

    expect(childrenLoader.load.mock.calls).toEqual([["books"]])
  })

  it("keeps the last children and reports nothing when a refresh fails", async () => {
    const childrenLoader = createChildrenLoader()
    const { queryClient } = renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)
    childrenLoader.load.mockRejectedValue(new Error("The source is offline."))

    showTabAgain()

    await waitFor(function expectRefreshFailed() {
      expect(childrenLoader.load).toHaveBeenCalledTimes(2)
      expect(queryClient.isFetching()).toBe(0)
    })
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
    expect(childrenLoader.onError).not.toHaveBeenCalled()
  })

  it("refreshes only the open folders that the user sees", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("comics", "Comics")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await clickFolder("Saga")
    await findTreeItem(/^Foundation/)
    await clickFolder("Comics")
    await findTreeItem(/^Watchmen/)
    await clickFolder("Books")
    await expectFolderExpanded("Books", false)
    childrenLoader.load.mockClear()

    showTabAgain()

    await waitFor(function expectComicsLoadedAgain() {
      expect(childrenLoader.load).toHaveBeenCalledWith("comics")
    })
    expect(childrenLoader.load.mock.calls).toEqual([["comics"]])
  })

  it("loads the children of an open folder again when the user opens its parent again", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await clickFolder("Saga")
    await findTreeItem(/^Foundation/)
    await clickFolder("Books")
    await expectFolderExpanded("Books", false)
    childrenLoader.load.mockClear()

    await clickFolder("Books")

    await waitFor(function expectBooksAndSagaLoadedAgain() {
      expect(childrenLoader.load.mock.calls).toEqual([["books"], ["saga"]])
    })
  })

  it("shows the last children of a folder that the user opens again while they load again", async () => {
    const childrenLoader = createChildrenLoader()
    renderTree(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        childrenLoader={childrenLoader}
      />,
    )
    await clickFolder("Books")
    await findTreeItem(/^Dune/)
    await clickFolder("Books")
    await expectFolderExpanded("Books", false)
    const reload = Promise.withResolvers<TreeNode[]>()
    childrenLoader.load.mockReturnValueOnce(reload.promise)

    await clickFolder("Books")

    await expectFolderExpanded("Books", true)
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
    expect(childrenLoader.load).toHaveBeenCalledTimes(2)
    reload.resolve(BOOKS_WITH_EMMA)
    expect(await findTreeItem(/^Emma/)).toBeTruthy()
  })

  it("keeps the children of a first load that ends before the tree renders", async () => {
    const childrenLoader = createChildrenLoader()
    const pendingReload = Promise.withResolvers<TreeNode[]>()
    childrenLoader.load
      .mockImplementationOnce(loadFromLibrary)
      .mockReturnValue(pendingReload.promise)
    const queryClient = createAppQueryClient()
    const { result } = renderHook(
      () =>
        useLazyTree({ items: [toFolder("books", "Books")], childrenLoader }),
      { wrapper: toQueryClientWrapper(queryClient) },
    )

    // act holds the render until its callback ends.
    await act(async function openBooksAndWaitBeforeRender() {
      result.current.onExpandedItemsChange(null, ["books"])
      await vi.waitFor(function expectFirstLoadEnded() {
        expect(queryClient.isFetching()).toBe(0)
      })
      await new Promise(function waitForTimersOfLoadEnd(resolve) {
        setTimeout(resolve, 0)
      })
    })

    expect(result.current.items[0]?.children.map((child) => child.id)).toEqual([
      "dune",
      "saga",
    ])
  })

  it("does not load again a folder whose first load fails before the tree renders", async () => {
    const childrenLoader = createChildrenLoader()
    childrenLoader.load.mockRejectedValueOnce(
      new Error("The source is offline."),
    )
    const queryClient = createAppQueryClient()
    const { result } = renderHook(
      () =>
        useLazyTree({ items: [toFolder("books", "Books")], childrenLoader }),
      { wrapper: toQueryClientWrapper(queryClient) },
    )

    // act holds the render until its callback ends.
    await act(async function openBooksAndWaitBeforeRender() {
      result.current.onExpandedItemsChange(null, ["books"])
      await vi.waitFor(function expectFirstLoadReported() {
        expect(childrenLoader.onError).toHaveBeenCalledTimes(1)
      })
    })

    expect(result.current.expandedItems).toEqual([])
    expect(childrenLoader.load).toHaveBeenCalledTimes(1)
  })
})
