import { extractDirectives, toDirectivesOfName } from "../directives"
import type { SynchronizeAbleItem } from "./types"

/**
 * What an item of a library sync becomes in the library:
 * - `root`: a folder with the `root` directive. It is not a collection, and
 *   the folders directly inside it can be.
 * - `aboveRoot`: a folder that holds a root at any depth. It is not a
 *   collection.
 * - `collection`: a folder with no collection above it, unless it has the
 *   `no_collection` directive.
 * - `folder`: any other folder. Its books join the collection above it.
 * - `book`: a file.
 * - `ignored`: an item with the `ignore` directive. Nothing under it is
 *   synced.
 *
 * The directives of an item are those in its name and those that the library
 * sync stores for it.
 */
export type LibrarySyncItemRole =
  | "root"
  | "aboveRoot"
  | "collection"
  | "folder"
  | "book"
  | "ignored"

type LibrarySyncTreeItem<T> = {
  name: string
  type: SynchronizeAbleItem["type"]
  /** The directives that the library sync stores for the item. */
  directives?: ReadonlyArray<string> | undefined
  /** The item is above a root that `children` does not show, such as in a folder not loaded yet. */
  isAboveRoot?: boolean | undefined
  children: ReadonlyArray<T>
}

type DirectedNode<T> = {
  item: T
  type: SynchronizeAbleItem["type"]
  isRoot: boolean
  isIgnored: boolean
  isNotACollection: boolean
  isAboveRoot: boolean
  children: DirectedNode<T>[]
}

const toRole = (
  node: DirectedNode<unknown>,
  hasCollectionAsParent: boolean,
): LibrarySyncItemRole => {
  if (node.isIgnored) return "ignored"

  if (node.type === "file") return "book"

  if (node.isRoot) return "root"

  if (node.isAboveRoot) return "aboveRoot"

  const isCollection = !hasCollectionAsParent && !node.isNotACollection

  return isCollection ? "collection" : "folder"
}

/**
 * The role of each item of a library sync tree, from its roots down. The
 * items under an ignored item get no role, since nothing under it is synced.
 */
export const toLibrarySyncItemRoles = <T>(
  topLevelItems: ReadonlyArray<T>,
  toTreeItem: (item: T) => LibrarySyncTreeItem<T>,
) => {
  const toDirectedNode = (item: T): DirectedNode<T> => {
    const {
      name,
      type,
      directives = [],
      isAboveRoot = false,
      children,
    } = toTreeItem(item)
    const { isRoot, isIgnored, isNotACollection } = extractDirectives([
      ...toDirectivesOfName(name),
      ...directives,
    ])
    const directedChildren = isIgnored ? [] : children.map(toDirectedNode)

    return {
      item,
      type,
      isRoot: type === "folder" && isRoot,
      isIgnored,
      isNotACollection,
      isAboveRoot:
        isAboveRoot ||
        directedChildren.some(function isRootOrAboveRoot(child) {
          return !child.isIgnored && (child.isRoot || child.isAboveRoot)
        }),
      children: directedChildren,
    }
  }

  const toRoleEntries = (
    nodes: ReadonlyArray<DirectedNode<T>>,
    hasCollectionAsParent: boolean,
  ): Array<[T, LibrarySyncItemRole]> =>
    nodes.flatMap(function toNodeAndChildrenRoles(node) {
      const role = toRole(node, hasCollectionAsParent)

      return [
        [node.item, role],
        ...toRoleEntries(
          node.children,
          hasCollectionAsParent || role === "collection",
        ),
      ]
    })

  return new Map(toRoleEntries(topLevelItems.map(toDirectedNode), false))
}
