import { extractDirectivesOfItem } from "../directives"
import type { SynchronizeAbleItem } from "./types"

/**
 * What an item of a library sync becomes in the library:
 * - `shelf`: a folder with no shelf above it, or with the `shelf` directive,
 *   unless it has the `not-shelf` directive.
 * - `folder`: any other folder. Its books join the shelf above it, if there
 *   is one.
 * - `book`: a file.
 * - `ignored`: an item with the `ignore` directive. Nothing under it is
 *   synced.
 *
 * The directives of an item are those in its name and those that the library
 * sync stores for it.
 */
export type LibrarySyncItemRole = "shelf" | "folder" | "book" | "ignored"

type LibrarySyncTreeItem<T> = {
  name: string
  type: SynchronizeAbleItem["type"]
  /** The directives that the library sync stores for the item. */
  directives?: ReadonlyArray<string> | undefined
  children: ReadonlyArray<T>
}

const toLibrarySyncItemRole = ({
  name,
  type,
  directives,
  hasShelfAsParent,
}: Omit<LibrarySyncTreeItem<unknown>, "children"> & {
  hasShelfAsParent: boolean
}): LibrarySyncItemRole => {
  const {
    isIgnored,
    isNotAShelf,
    isShelf: hasShelfDirective,
  } = extractDirectivesOfItem({ name, directives })

  if (isIgnored) return "ignored"

  if (type === "file") return "book"

  const isShelf = !isNotAShelf && (hasShelfDirective || !hasShelfAsParent)

  return isShelf ? "shelf" : "folder"
}

/**
 * The role of each item of a library sync tree, from its top-level items
 * down. The items under an ignored item get no role, since nothing under it
 * is synced.
 */
export const toLibrarySyncItemRoles = <T>(
  topLevelItems: ReadonlyArray<T>,
  toTreeItem: (item: T) => LibrarySyncTreeItem<T>,
) => {
  const toRoleEntries = (
    items: ReadonlyArray<T>,
    hasShelfAsParent: boolean,
  ): Array<[T, LibrarySyncItemRole]> =>
    items.flatMap(function toItemAndChildrenRoles(item) {
      const { children, ...treeItem } = toTreeItem(item)
      const role = toLibrarySyncItemRole({ ...treeItem, hasShelfAsParent })
      const childRoles =
        role === "ignored"
          ? []
          : toRoleEntries(children, hasShelfAsParent || role === "shelf")

      return [[item, role], ...childRoles]
    })

  return new Map(toRoleEntries(topLevelItems, false))
}
