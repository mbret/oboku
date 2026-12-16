import { isFileSupported } from "@oboku/shared"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ComponentProps, SyntheticEvent } from "react"
import { TreeView } from "./TreeView"
import type { TreeNode } from "./types"

/** Id suffix for placeholder child added so MUI shows expand arrow on empty folders */
const PLACEHOLDER_SUFFIX = "__placeholder"
const EMPTY_ITEM_IDS: string[] = []

function isPlaceholderId(id: string): boolean {
  return id.endsWith(PLACEHOLDER_SUFFIX)
}

/**
 * MUI only treats an item as expandable when it has at least one child.
 * Ensure every folder has a placeholder child so the arrow appears and expand works.
 */
function ensureFolderExpandable(items: TreeNode[]): TreeNode[] {
  return items.map((item) => {
    if (item.type === "folder" && (item.children?.length ?? 0) === 0) {
      return {
        ...item,
        children: [
          {
            id: `${item.id}${PLACEHOLDER_SUFFIX}`,
            label: "",
            type: "file",
            children: [],
          },
        ],
      }
    }
    if (item.children?.length) {
      return {
        ...item,
        children: ensureFolderExpandable(item.children),
      }
    }
    return item
  })
}

function toDisplayedTree(items: TreeNode[], canLoadChildren: boolean) {
  return canLoadChildren ? ensureFolderExpandable(items) : items
}

function isFolderOrUnsupportedFile(item: TreeNode): boolean {
  return (
    item.type === "folder" ||
    (item.type === "file" &&
      !isFileSupported({ name: item.label, mimeType: item.fileType }))
  )
}

/** True if the folder has no real children yet (only placeholder or none) */
function needsLoad(node: TreeNode): boolean {
  if (node.type !== "folder" || node.isLoading) return false
  const c = node.children ?? []
  if (c.length === 0) return true
  if (c.length === 1 && isPlaceholderId(c[0]?.id ?? "")) return true
  return false
}

function updateNode(
  items: TreeNode[],
  nodeId: string,
  updater: (node: TreeNode) => TreeNode,
): TreeNode[] {
  return items.map((item) => {
    if (item.id === nodeId) return updater(item)
    if (item.children?.length) {
      return {
        ...item,
        children: updateNode(item.children, nodeId, updater),
      }
    }
    return item
  })
}

function isSameContent<Value>(valueA: Value, valueB: Value) {
  return valueA === valueB || JSON.stringify(valueA) === JSON.stringify(valueB)
}

/** Keeps the identity of the first value while later values have the same content. */
function useFirstOfSameContent<Value>(value: Value): Value {
  const [firstValue, setFirstValue] = useState(value)
  const isFirstValueCurrent = isSameContent(firstValue, value)

  if (!isFirstValueCurrent) setFirstValue(value)

  return isFirstValueCurrent ? firstValue : value
}

function findNode(items: TreeNode[], nodeId: string): TreeNode | undefined {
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

type LazyTreeViewProps = {
  /**
   * Initial root-level items (e.g. from first listing). The tree starts over
   * when their content changes, not when a new array has the same items.
   */
  initialItems: TreeNode[]
  /** Branches to expand when the tree is initialized/reset. */
  initialExpandedItems?: string[]
  /**
   * Loads the children of a folder when the user opens it. Returned nodes are
   * merged into the tree. Without it, each folder holds all its children, so
   * a folder without children shows no expand arrow.
   */
  onLoadChildren?: FolderLoader
  /** Called whenever the tree is updated (so parent can collect selected nodes). */
  onTreeChange?: (tree: TreeNode[]) => void
  /** Controlled selected item ids (for multi-select). */
  selectedItems?: string[]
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

/**
 * Lazy-loading tree using the shared MUI TreeView. Keeps tree state and fetches
 * children on expand; passes the tree to TreeView (RichTreeView) and notifies
 * the parent via onTreeChange so selection can be resolved to full nodes.
 */
export const LazyTreeView = ({
  initialItems: givenInitialItems,
  initialExpandedItems: givenInitialExpandedItems = EMPTY_ITEM_IDS,
  onLoadChildren,
  onTreeChange,
  selectedItems = EMPTY_ITEM_IDS,
  onSelectedItemsChange,
  isItemSelectionDisabled: isItemSelectionDisabledProp,
  checkboxSelection = true,
  renderItemEnd,
}: LazyTreeViewProps) => {
  const initialItems = useFirstOfSameContent(givenInitialItems)
  const initialExpandedItems = useFirstOfSameContent(givenInitialExpandedItems)
  const canLoadChildren = onLoadChildren !== undefined
  const [tree, setTree] = useState<TreeNode[]>(() =>
    toDisplayedTree(initialItems, canLoadChildren),
  )
  const [expandedItems, setExpandedItems] = useState<string[]>([])
  const expandedRef = useRef<string[]>([])
  const treeRef = useRef<TreeNode[]>(
    toDisplayedTree(initialItems, canLoadChildren),
  )
  const onTreeChangeRef = useRef(onTreeChange)

  useEffect(() => {
    onTreeChangeRef.current = onTreeChange
  }, [onTreeChange])

  useEffect(() => {
    const nextTree = toDisplayedTree(initialItems, canLoadChildren)

    setTree(nextTree)
    setExpandedItems(initialExpandedItems)
    expandedRef.current = initialExpandedItems
    treeRef.current = nextTree
  }, [initialExpandedItems, initialItems, canLoadChildren])

  useEffect(() => {
    treeRef.current = tree
    onTreeChangeRef.current?.(tree)
  }, [tree])

  const loadChildrenIfNeeded = useCallback(
    async (nodeId: string) => {
      if (!onLoadChildren || isPlaceholderId(nodeId)) return
      const node = findNode(treeRef.current, nodeId)
      if (!node || !needsLoad(node)) return

      setTree((prev) =>
        updateNode(prev, nodeId, (n) => ({ ...n, isLoading: true })),
      )

      try {
        const children = await onLoadChildren(nodeId)
        const childrenWithExpandableFolders = ensureFolderExpandable(children)
        setTree((prev) =>
          updateNode(prev, nodeId, (n) => ({
            ...n,
            children: childrenWithExpandableFolders,
            isLoading: false,
          })),
        )
      } catch {
        setTree((prev) =>
          updateNode(prev, nodeId, (n) => ({ ...n, isLoading: false })),
        )
      }
    },
    [onLoadChildren],
  )

  const handleExpandedItemsChange = useCallback(
    (_event: SyntheticEvent | null, itemIds: string[]) => {
      const prev = expandedRef.current
      setExpandedItems(itemIds)
      expandedRef.current = itemIds
      const added = itemIds.filter((id) => !prev.includes(id))
      added.forEach((id) => void loadChildrenIfNeeded(id))
    },
    [loadChildrenIfNeeded],
  )

  useEffect(() => {
    // The tree may have started over in this same commit, before this state
    // follows it: the ref already holds the items open in the new tree.
    expandedItems
      .filter(function isOpenInCurrentTree(itemId) {
        return expandedRef.current.includes(itemId)
      })
      .forEach((itemId) => {
        void loadChildrenIfNeeded(itemId)
      })
  }, [expandedItems, loadChildrenIfNeeded])

  const isItemSelectionDisabled = useMemo(() => {
    const isDisabledForCaller =
      isItemSelectionDisabledProp ?? isFolderOrUnsupportedFile

    return (item: TreeNode) =>
      isPlaceholderId(item.id) || isDisabledForCaller(item)
  }, [isItemSelectionDisabledProp])

  return (
    <TreeView
      items={tree}
      expandedItems={expandedItems}
      onExpandedItemsChange={handleExpandedItemsChange}
      selectedItems={selectedItems}
      onSelectedItemsChange={onSelectedItemsChange}
      isItemSelectionDisabled={isItemSelectionDisabled}
      checkboxSelection={checkboxSelection}
      disableSelection={!checkboxSelection}
      renderItemEnd={renderItemEnd}
      multiSelect
    />
  )
}
