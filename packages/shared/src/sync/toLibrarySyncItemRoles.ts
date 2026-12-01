import { extractDirectivesFromName } from "../directives"
import type { SynchronizeAbleItem } from "./types"

/**
 * What an item of a library sync becomes in the library:
 * - `collection`: a folder with no collection above it, unless its name holds
 *   the `no_collection` directive.
 * - `folder`: any other folder. Its books join the collection above it.
 * - `book`: a file.
 * - `ignored`: an item whose name holds the `ignore` directive. Nothing under
 *   it is synced.
 */
export type LibrarySyncItemRole = "collection" | "folder" | "book" | "ignored"

/** One item of a library sync tree, as {@link toLibrarySyncItemRoles} reads it. */
type LibrarySyncTreeItem<T> = {
  name: string
  type: SynchronizeAbleItem["type"]
  children: ReadonlyArray<T>
}

const toLibrarySyncItemRole = ({
  name,
  type,
  hasCollectionAsParent,
}: Omit<LibrarySyncTreeItem<unknown>, "children"> & {
  hasCollectionAsParent: boolean
}): LibrarySyncItemRole => {
  const { isIgnored, isNotACollection } = extractDirectivesFromName(name)

  if (isIgnored) return "ignored"

  if (type === "file") return "book"

  const isCollection = !hasCollectionAsParent && !isNotACollection

  return isCollection ? "collection" : "folder"
}

/**
 * The role of each item of a library sync tree, from its roots down. The
 * items under an ignored item get no role, since nothing under it is synced.
 */
export const toLibrarySyncItemRoles = <T>(
  roots: ReadonlyArray<T>,
  toTreeItem: (item: T) => LibrarySyncTreeItem<T>,
) => {
  const toRoleEntries = (
    items: ReadonlyArray<T>,
    hasCollectionAsParent: boolean,
  ): Array<[T, LibrarySyncItemRole]> =>
    items.flatMap(function toItemAndChildrenRoles(item) {
      const { children, ...treeItem } = toTreeItem(item)
      const role = toLibrarySyncItemRole({ ...treeItem, hasCollectionAsParent })
      const childRoles =
        role === "ignored"
          ? []
          : toRoleEntries(
              children,
              hasCollectionAsParent || role === "collection",
            )

      return [[item, role], ...childRoles]
    })

  return new Map(toRoleEntries(roots, false))
}
