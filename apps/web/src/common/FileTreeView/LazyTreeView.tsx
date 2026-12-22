import { isFileSupported } from "@oboku/shared"
import {
  queryOptions,
  type UseQueryResult,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query"
import {
  type ComponentProps,
  type SyntheticEvent,
  useId,
  useState,
} from "react"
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

type FolderLoader = (nodeId: string) => Promise<TreeNode[]>

export type ChildrenLoader = {
  /** Loads the children of a folder. It rejects when the load fails. */
  load: FolderLoader
  /** Reports the error of the first load of a folder, which the user starts by opening it. */
  onError: (error: unknown) => void
}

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
 * The first load of a folder starts before the tree watches the folder, and
 * can end before React renders.
 */
const UNWATCHED_FOLDER_CACHE_TIME = 60_000

const toFolderChildrenQueryOptions = ({
  treeId,
  folderId,
  load,
}: {
  treeId: string
  folderId: string
  load: FolderLoader
}) =>
  queryOptions({
    queryKey: ["lazy-tree-folder-children", treeId, folderId],
    queryFn: function loadFolderChildren() {
      return load(folderId)
    },
    staleTime: 0,
    gcTime: UNWATCHED_FOLDER_CACHE_TIME,
    retry: false,
    networkMode: "always",
    meta: { suppressErrorLog: true },
  })

type FolderQueriesInput = {
  treeId: string
  folderIds: ReadonlyArray<string>
  load: FolderLoader
}

/** Keeps the children of each folder, also while it is closed, and loads only the missing ones. */
const toKeptFolderQueries = ({ treeId, folderIds, load }: FolderQueriesInput) =>
  folderIds.map(function toKeptFolderQuery(folderId) {
    return {
      ...toFolderChildrenQueryOptions({ treeId, folderId, load }),
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }
  })

const toRefreshedFolderQueries = ({
  treeId,
  folderIds,
  load,
}: FolderQueriesInput) =>
  folderIds.map(function toRefreshedFolderQuery(folderId) {
    return {
      ...toFolderChildrenQueryOptions({ treeId, folderId, load }),
      refetchOnMount: true,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    }
  })

/**
 * The state of a tree that loads the children of a folder when the user opens
 * it. It keeps the loaded children and the open folders by id, so a folder
 * that stays in `items` when they change keeps its children and stays open.
 * - `defaultExpandedItems` show open until the user closes them. Give only
 *   folders that come with their children.
 * - Opening a folder loads its children the first time.
 *   `childrenLoader.onError` reports that load if it fails, and the folder
 *   closes, so that opening it again loads it again. Opening a folder while
 *   its children load joins that load.
 * - Each loaded folder that shows open loads its children again when it or its
 *   parent opens, when the tab shows again and when the network comes back. It
 *   shows its last children while they load. If such a load fails, the folder
 *   keeps its last children and nothing reports the error.
 * - Without `childrenLoader`, each folder holds all its children, so a folder
 *   without children shows no expand arrow.
 * - A loaded child that is also in `items` shows only at the top.
 */
export function useLazyTree({
  items,
  defaultExpandedItems,
  childrenLoader,
}: {
  items: ReadonlyArray<TreeNode>
  defaultExpandedItems?: ReadonlyArray<string>
  childrenLoader?: ChildrenLoader
}): LazyTree {
  const treeId = useId()
  const queryClient = useQueryClient()
  const [loadedFolderIds, setLoadedFolderIds] = useState<ReadonlySet<string>>(
    new Set(),
  )
  const [isExpandedById, setIsExpandedById] = useState<
    ReadonlyMap<string, boolean>
  >(new Map())
  const loadedFolderIdList = [...loadedFolderIds]
  const loadedFolderQueries = useQueries({
    queries: childrenLoader
      ? toKeptFolderQueries({
          treeId,
          folderIds: loadedFolderIdList,
          load: childrenLoader.load,
        })
      : [],
  })
  const queryByFolderId = new Map(
    loadedFolderIdList.flatMap(function toQueryEntry(folderId, index): [
      string,
      UseQueryResult<TreeNode[]>,
    ][] {
      const query = loadedFolderQueries[index]

      return query ? [[folderId, query]] : []
    }),
  )
  const topItemIds = new Set(items.map((item) => item.id))

  const toShownNode = (node: TreeNode): TreeNode => {
    const query = queryByFolderId.get(node.id)
    const loadedChildren = query?.data?.filter(function isNotATopItem(child) {
      return !topItemIds.has(child.id)
    })
    const hasUnknownChildren =
      childrenLoader !== undefined &&
      node.type === "folder" &&
      node.children.length === 0 &&
      loadedChildren === undefined

    const isLoadingChildren =
      query !== undefined && query.data === undefined && query.isFetching

    return {
      ...node,
      isLoading: isLoadingChildren,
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

  const toShownOpenFolderIds = (nodes: ReadonlyArray<TreeNode>): string[] =>
    nodes.flatMap(function toOpenFolderIds(node) {
      return isExpanded(node.id)
        ? [node.id, ...toShownOpenFolderIds(node.children)]
        : []
    })
  const shownLoadedFolderIds = toShownOpenFolderIds(shownItems).filter(
    (folderId) => queryByFolderId.has(folderId),
  )

  useQueries({
    queries: childrenLoader
      ? toRefreshedFolderQueries({
          treeId,
          folderIds: shownLoadedFolderIds,
          load: childrenLoader.load,
        })
      : [],
  })

  const isFolderToLoad = (folderId: string) => {
    const folder = findNode(shownItems, folderId)
    const isLoadingIt = queryByFolderId.get(folderId)?.isFetching ?? false

    return folder !== undefined && isWaitingForChildren(folder) && !isLoadingIt
  }

  const closeFailedFolder = (failedFolderId: string) => {
    setIsExpandedById(function setClosed(isExpandedById) {
      return new Map([...isExpandedById, [failedFolderId, false]])
    })
    setLoadedFolderIds(function removeFailedFolder(folderIds) {
      return folderIds.difference(new Set([failedFolderId]))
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

      if (!childrenLoader) return

      const openedFolderIdsToLoad = openedIds.filter(isFolderToLoad)

      setLoadedFolderIds(function addOpenedFolders(folderIds) {
        return new Set([...folderIds, ...openedFolderIdsToLoad])
      })
      openedFolderIdsToLoad.forEach(function loadOpenedFolder(folderId) {
        queryClient
          .query(
            toFolderChildrenQueryOptions({
              treeId,
              folderId,
              load: childrenLoader.load,
            }),
          )
          .catch(function closeAndReportFolder(error: unknown) {
            closeFailedFolder(folderId)
            childrenLoader.onError(error)
          })
      })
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
