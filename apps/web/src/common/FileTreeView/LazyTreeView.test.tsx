import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { type FolderLoader, LazyTreeView, useLazyTree } from "./LazyTreeView"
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

async function loadBooksFolder(): Promise<TreeNode[]> {
  return [toFile("dune", "Dune.epub"), toFolder("saga", "Saga")]
}

function LazyTreeOf({
  items,
  onLoadChildren = loadBooksFolder,
}: {
  items: TreeNode[]
  onLoadChildren?: FolderLoader
}) {
  const tree = useLazyTree({ items, onLoadChildren })

  return <LazyTreeView tree={tree} selectedItems={NO_ITEM_IDS} />
}

const findTreeItem = (name: RegExp) => screen.findByRole("treeitem", { name })

const clickBooksFolder = async () => {
  const booksItem = await findTreeItem(/^Books/)
  fireEvent.click(within(booksItem).getByText("Books"))
}

afterEach(cleanup)

describe("LazyTreeView", () => {
  it("keeps an open folder and its children when its items change", async () => {
    const { rerender } = render(
      <LazyTreeOf items={[toFolder("books", "Books")]} />,
    )
    await clickBooksFolder()
    await findTreeItem(/^Dune/)

    rerender(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("comics", "Comics")]}
      />,
    )

    expect(await findTreeItem(/^Comics/)).toBeTruthy()
    expect((await findTreeItem(/^Books/)).getAttribute("aria-expanded")).toBe(
      "true",
    )
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
  })

  it("removes an item that leaves its items", async () => {
    const { rerender } = render(
      <LazyTreeOf items={[toFolder("books", "Books")]} />,
    )
    await findTreeItem(/^Books/)

    rerender(<LazyTreeOf items={[toFolder("comics", "Comics")]} />)

    await findTreeItem(/^Comics/)
    expect(screen.queryByRole("treeitem", { name: /^Books/ })).toBeNull()
  })

  it("shows a loaded child that joins its items only at the top", async () => {
    const { rerender } = render(
      <LazyTreeOf items={[toFolder("books", "Books")]} />,
    )
    await clickBooksFolder()
    await findTreeItem(/^Saga/)

    rerender(
      <LazyTreeOf
        items={[toFolder("books", "Books"), toFolder("saga", "Saga")]}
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

  it("loads a folder again when the user opens it again after it failed to load", async () => {
    const onLoadChildren = vi
      .fn<FolderLoader>()
      .mockRejectedValueOnce(new Error("The source is offline."))
      .mockImplementation(loadBooksFolder)
    render(
      <LazyTreeOf
        items={[toFolder("books", "Books")]}
        onLoadChildren={onLoadChildren}
      />,
    )

    await clickBooksFolder()
    await waitFor(function expectLoadFinished() {
      expect(onLoadChildren).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole("progressbar")).toBeNull()
    })
    await clickBooksFolder()
    await clickBooksFolder()

    expect(await findTreeItem(/^Dune/)).toBeTruthy()
    expect(onLoadChildren).toHaveBeenCalledTimes(2)
  })
})
