import type { ItemIdentity, StoredDirectives } from "@oboku/shared"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { expect, type Mock } from "vitest"

export const findTreeViewItem = async (name: RegExp) => {
  const [item] = await screen.findAllByRole("treeitem", { name })

  if (!item) throw new Error(`${name} is not in the tree view`)

  return item
}

export const ownChipsOf = (treeItem: HTMLElement) =>
  within(treeItem)
    .queryAllByText(/^(Shelf|Not a shelf|Ignored)$/)
    .filter((chip) => chip.closest('[role="treeitem"]') === treeItem)
    .map((chip) => chip.textContent)

export const openDirectivesOf = async (itemName: string) => {
  fireEvent.click(
    screen.getByRole("button", { name: `Directives of ${itemName}` }),
  )

  return screen.findByRole("dialog", { name: `Directives of ${itemName}` })
}

export const applyDirectives = (dialog: HTMLElement) => {
  fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }))
}

export const chooseShelf = async (
  itemName: string,
  choice: "Default" | "Shelf" | "Not a shelf",
) => {
  const dialog = await openDirectivesOf(itemName)

  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Shelf" }))
  fireEvent.click(await screen.findByRole("option", { name: choice }))
  applyDirectives(dialog)
}

export const save = async (onSubmit: Mock) => {
  fireEvent.click(screen.getByRole("button", { name: "Save" }))

  await waitFor(function expectSubmitted() {
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
}

export const storedFor = (
  target: ItemIdentity | undefined,
  directives: string[],
): StoredDirectives => {
  if (!target) throw new Error("The item has no identity")

  return { target, directives }
}
