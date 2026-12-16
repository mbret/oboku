import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { LazyTreeView } from "./LazyTreeView"
import type { TreeNode } from "./types"

const toFolder = (id: string, label: string): TreeNode => ({
  id,
  label,
  type: "folder",
  children: [],
})

async function loadBooksFolder(): Promise<TreeNode[]> {
  return [{ id: "dune", label: "Dune.epub", type: "file", children: [] }]
}

const findTreeItem = (name: RegExp) => screen.findByRole("treeitem", { name })

afterEach(cleanup)

describe("LazyTreeView", () => {
  it("keeps an open folder and its children when it gets a new array with the same items", async () => {
    const { rerender } = render(
      <LazyTreeView
        initialItems={[toFolder("books", "Books")]}
        onLoadChildren={loadBooksFolder}
      />,
    )
    const booksItem = await findTreeItem(/^Books/)
    fireEvent.click(within(booksItem).getByText("Books"))
    await findTreeItem(/^Dune/)

    rerender(
      <LazyTreeView
        initialItems={[toFolder("books", "Books")]}
        onLoadChildren={loadBooksFolder}
      />,
    )

    expect((await findTreeItem(/^Books/)).getAttribute("aria-expanded")).toBe(
      "true",
    )
    expect(await findTreeItem(/^Dune/)).toBeTruthy()
  })

  it("shows the new items when its items change", async () => {
    const { rerender } = render(
      <LazyTreeView
        initialItems={[toFolder("books", "Books")]}
        onLoadChildren={loadBooksFolder}
      />,
    )
    await findTreeItem(/^Books/)

    rerender(
      <LazyTreeView
        initialItems={[toFolder("comics", "Comics")]}
        onLoadChildren={loadBooksFolder}
      />,
    )

    await findTreeItem(/^Comics/)
    expect(screen.queryByRole("treeitem", { name: /^Books/ })).toBeNull()
  })
})
