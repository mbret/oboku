import { Chip, styled } from "@mui/material"
import { type LibrarySyncItemRole, toLibrarySyncItemRoles } from "@oboku/shared"
import { useState } from "react"
import {
  LazyTreeView,
  type LazyTreeViewProps,
  type TreeNode,
} from "../../../common/FileTreeView"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

const ROLE_LABELS: Record<LibrarySyncItemRole, string | undefined> = {
  collection: "Collection",
  folder: undefined,
  book: undefined,
  ignored: "Ignored",
}

const toFolderIdsWithChildren = (nodes: ReadonlyArray<TreeNode>): string[] =>
  nodes.flatMap(function toIdsWithChildren(node) {
    return node.children.length > 0
      ? [node.id, ...toFolderIdsWithChildren(node.children)]
      : []
  })

/**
 * Shows each item that a library sync covers as it will be in the library: a
 * collection, or ignored. The folders that come with their children, such as
 * the parents of a pick, start open. The others load their children when
 * opened. With `removal`, the user can tick the picks and remove them.
 */
export function LocationsTreeView({
  roots,
  onLoadChildren,
  removal,
}: {
  roots: TreeNode[]
  onLoadChildren: LazyTreeViewProps["onLoadChildren"]
  removal?: {
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
  }
}) {
  const [tree, setTree] = useState(roots)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const rolesById = new Map(
    Array.from(
      toLibrarySyncItemRoles(tree, function toTreeItem(node) {
        return {
          name: node.label,
          type: node.type ?? "file",
          children: node.children,
        }
      }),
      ([node, role]) => [node.id, role],
    ),
  )

  const treeView = (
    <LazyTreeView
      initialItems={roots}
      initialExpandedItems={toFolderIdsWithChildren(roots)}
      onLoadChildren={onLoadChildren}
      onTreeChange={setTree}
      checkboxSelection={!!removal}
      selectedItems={selectedIds}
      onSelectedItemsChange={function selectLocations(_event, itemIds) {
        setSelectedIds(itemIds)
      }}
      isItemSelectionDisabled={function isNotALocation(item) {
        return !removal?.locationIds.includes(item.id)
      }}
      renderItemEnd={function renderRoleChip(itemId) {
        const role = rolesById.get(itemId)
        const label = role && ROLE_LABELS[role]

        return label ? <RoleChip size="small" label={label} /> : null
      }}
    />
  )

  if (!removal) return treeView

  const selectedLocationIds = selectedIds.filter((id) =>
    removal.locationIds.includes(id),
  )

  return (
    <TreeActionsSection
      onRemoveSelectedLocations={function removeSelectedLocations() {
        removal.onRemoveLocations(selectedLocationIds)
        setSelectedIds([])
      }}
      selectedLocationsCount={selectedLocationIds.length}
    >
      {treeView}
    </TreeActionsSection>
  )
}
