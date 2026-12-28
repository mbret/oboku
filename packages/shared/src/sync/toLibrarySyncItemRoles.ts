import type { BaseLibrarySyncDocType, ShelfFolders } from "../db/docTypes"
import { extractDirectivesOfItem } from "../directives"
import type { SynchronizeAbleItem } from "./types"

export const getShelfFolders = ({
  shelfFolders,
}: Pick<BaseLibrarySyncDocType, "shelfFolders">): ShelfFolders =>
  shelfFolders ?? "top-folders"

/**
 * What an item of a library sync becomes in the library:
 * - `shelf`: a folder that `shelfFolders` makes a shelf, or a folder with the
 *   `shelf` directive, unless it has the `not-shelf` directive.
 * - `folder`: any other folder. Its books join the nearest shelf above it, if
 *   there is one.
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
  shelfFolders,
}: Omit<LibrarySyncTreeItem<unknown>, "children"> & {
  hasShelfAsParent: boolean
  shelfFolders: ShelfFolders
}): LibrarySyncItemRole => {
  const {
    isIgnored,
    isNotAShelf,
    isShelf: hasShelfDirective,
  } = extractDirectivesOfItem({ name, directives })

  if (isIgnored) return "ignored"

  if (type === "file") return "book"

  const isShelfByDefault = shelfFolders === "every-folder" || !hasShelfAsParent
  const isShelf = !isNotAShelf && (hasShelfDirective || isShelfByDefault)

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
  { shelfFolders }: { shelfFolders: ShelfFolders },
) => {
  const toRoleEntries = (
    items: ReadonlyArray<T>,
    hasShelfAsParent: boolean,
  ): Array<[T, LibrarySyncItemRole]> =>
    items.flatMap(function toItemAndChildrenRoles(item) {
      const { children, ...treeItem } = toTreeItem(item)
      const role = toLibrarySyncItemRole({
        ...treeItem,
        hasShelfAsParent,
        shelfFolders,
      })
      const childRoles =
        role === "ignored"
          ? []
          : toRoleEntries(children, hasShelfAsParent || role === "shelf")

      return [[item, role], ...childRoles]
    })

  return new Map(toRoleEntries(topLevelItems, false))
}
