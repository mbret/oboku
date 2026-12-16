import { isFileSupported } from "@oboku/shared"
import { type ComponentProps, type SyntheticEvent, useState } from "react"
import { TreeView } from "./TreeView"
import type { TreeNode } from "./types"

const PLACEHOLDER_SUFFIX = "__placeholder"

function isPlaceholderId(id: string): boolean {
  return id.endsWith(PLACEHOLDER_SUFFIX)
}

/** MUI shows the expand arrow of an item only when it has a child. */
const toPlaceholder = (folderId: string): TreeNode => ({
  id: `${folderId}${PLACEHOLDER_SUFFIX}`,
  label: "",
  type: "file",
  children: [],
})

const isWaitingForChildren = (node: TreeNode) =>
  node.children.some((child) => isPlaceholderId(child.id))

function isFolderOrUnsupportedFile(item: TreeNode): boolean {
  return (
    item.type === "folder" ||
    (item.type === "file" &&
      !isFileSupported({ name: item.label, mimeType: item.fileType }))
  )
}

function findNode(
  items: ReadonlyArray<TreeNode>,
  nodeId: string,
): TreeNode | undefined {
  for (const item of items) {
    if (item.id === nodeId) return item
    if (item.children?.length) {
      const child = findNode(item.children, nodeId)
      if (child) return child
    }
  }
  return undefined
}

export type FolderLoader = (nodeId: string) => Promise<TreeNode[]>

export type LazyTree = {
  /** The items with the children loaded so far, as the tree shows them. */
  items: TreeNode[]
  expandedItems: string[]
  onExpandedItemsChange: (
    event: SyntheticEvent | null,
    itemIds: string[],
  ) => void
}

/**
 * The state of a tree that loads the children of a folder when the user opens
 * it. It keeps the loaded children and the open folders by id, so a folder
 * that stays in `items` when they change keeps its children and stays open.
 * - `defaultExpandedItems` show open until the user closes them. Give only
 *   folders that come with their children.
 * - `onLoadChildren` reports its own errors. A folder that fails to load
 *   loads again when the user opens it again. Without `onLoadChildren`, each
 *   folder holds all its children, so a folder without children shows no
 *   expand arrow.
 * - A loaded child that is also in `items` shows only at the top.
 */
export function useLazyTree({
  items,
  defaultExpandedItems,
  onLoadChildren,
}: {
  items: ReadonlyArray<TreeNode>
  defaultExpandedItems?: ReadonlyArray<string>
  onLoadChildren?: FolderLoader
}): LazyTree {
  const [loadedChildrenById, setLoadedChildrenById] = useState<
    ReadonlyMap<string, ReadonlyArray<TreeNode>>
  >(new Map())
  const [loadingIds, setLoadingIds] = useState<ReadonlySet<string>>(new Set())
  const [isExpandedById, setIsExpandedById] = useState<
    ReadonlyMap<string, boolean>
  >(new Map())
  const topItemIds = new Set(items.map((item) => item.id))

  const toShownNode = (node: TreeNode): TreeNode => {
    const loadedChildren = loadedChildrenById
      .get(node.id)
      ?.filter(function isNotATopItem(child) {
        return !topItemIds.has(child.id)
      })
    const hasUnknownChildren =
      onLoadChildren !== undefined &&
      node.type === "folder" &&
      node.children.length === 0 &&
      loadedChildren === undefined

    return {
      ...node,
      isLoading: loadingIds.has(node.id),
      children: hasUnknownChildren
        ? [toPlaceholder(node.id)]
        : (loadedChildren ?? node.children).map(toShownNode),
    }
  }
  const shownItems = items.map(toShownNode)

  const isExpanded = (itemId: string) =>
    isExpandedById.get(itemId) ?? defaultExpandedItems?.includes(itemId)
  const expandedItems = [
    ...new Set([...(defaultExpandedItems ?? []), ...isExpandedById.keys()]),
  ].filter(isExpanded)

  const loadChildrenIfUnknown = async (folderId: string) => {
    const folder = findNode(shownItems, folderId)
    const isFolderToLoad =
      folder !== undefined && isWaitingForChildren(folder) && !folder.isLoading

    if (!onLoadChildren || !isFolderToLoad) return

    setLoadingIds(function addLoadingId(ids) {
      return new Set(ids).add(folderId)
    })

    const children = await onLoadChildren(folderId).catch(
      function leaveFolderToLoadAgain() {
        return undefined
      },
    )

    if (children) {
      setLoadedChildrenById(function addLoadedChildren(childrenById) {
        return new Map(childrenById).set(folderId, children)
      })
    }
    setLoadingIds(function removeLoadingId(ids) {
      const nextIds = new Set(ids)
      nextIds.delete(folderId)
      return nextIds
    })
  }

  return {
    items: shownItems,
    expandedItems,
    onExpandedItemsChange: function openOrCloseFolders(_event, itemIds) {
      const openedIds = itemIds.filter((id) => !expandedItems.includes(id))
      const closedIds = expandedItems.filter((id) => !itemIds.includes(id))

      setIsExpandedById(function setOpenedAndClosed(isExpandedById) {
        return new Map([
          ...isExpandedById,
          ...openedIds.map((id): [string, boolean] => [id, true]),
          ...closedIds.map((id): [string, boolean] => [id, false]),
        ])
      })
      openedIds.forEach((id) => void loadChildrenIfUnknown(id))
    },
  }
}

type LazyTreeViewProps = {
  tree: LazyTree
  /** Controlled selected item ids (for multi-select). */
  selectedItems: string[]
  /** Called when selection changes. */
  onSelectedItemsChange?: (
    event: SyntheticEvent | null,
    itemIds: string[],
  ) => void
  /**
   * The items that cannot be selected: by default, folders and unsupported
   * files. The placeholder of a folder not loaded yet never can.
   */
  isItemSelectionDisabled?: (item: TreeNode) => boolean
  /** Shows a checkbox on each item. Without them, no item can be selected. */
  checkboxSelection?: boolean
  renderItemEnd?: ComponentProps<typeof TreeView>["renderItemEnd"]
}

/** Shows the tree of `useLazyTree` with the shared MUI TreeView. */
export function LazyTreeView({
  tree,
  selectedItems,
  onSelectedItemsChange,
  isItemSelectionDisabled,
  checkboxSelection,
  renderItemEnd,
}: LazyTreeViewProps) {
  const hasCheckboxes = checkboxSelection ?? true

  return (
    <TreeView
      items={tree.items}
      expandedItems={tree.expandedItems}
      onExpandedItemsChange={tree.onExpandedItemsChange}
      selectedItems={selectedItems}
      onSelectedItemsChange={onSelectedItemsChange}
      isItemSelectionDisabled={function isNotSelectable(item) {
        return (
          isPlaceholderId(item.id) ||
          (isItemSelectionDisabled ?? isFolderOrUnsupportedFile)(item)
        )
      }}
      checkboxSelection={hasCheckboxes}
      disableSelection={!hasCheckboxes}
      renderItemEnd={renderItemEnd}
      multiSelect
    />
  )
}
