import { Chip, styled } from "@mui/material"
import { type LibrarySyncItemRole, toLibrarySyncItemRoles } from "@oboku/shared"
import { useState } from "react"
import {
  LazyTreeView,
  type LazyTreeViewProps,
  type TreeNode,
} from "../../../common/FileTreeView"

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

function RolesTreeView({
  roots,
  initialExpandedItems,
  onLoadChildren,
}: {
  roots: TreeNode[]
  initialExpandedItems: string[]
  onLoadChildren: LazyTreeViewProps["onLoadChildren"]
}) {
  const [tree, setTree] = useState(roots)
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

  return (
    <LazyTreeView
      initialItems={roots}
      initialExpandedItems={initialExpandedItems}
      onLoadChildren={onLoadChildren}
      onTreeChange={setTree}
      checkboxSelection={false}
      renderItemEnd={function renderRoleChip(itemId) {
        const role = rolesById.get(itemId)
        const label = role && ROLE_LABELS[role]

        return label ? <RoleChip size="small" label={label} /> : null
      }}
    />
  )
}

/**
 * Shows each item that a library sync covers as it will be in the library: a
 * collection, or ignored. The folders that come with their children, such as
 * the parents of a pick, start open. The others load their children when
 * opened.
 */
export function LocationsTreeView({
  roots,
  onLoadChildren,
}: {
  roots: TreeNode[]
  onLoadChildren: LazyTreeViewProps["onLoadChildren"]
}) {
  // LazyTreeView starts over when `initialExpandedItems` changes, and
  // RolesTreeView renders again on each tree change: the open folders are
  // listed here, where a tree change does not render again.
  return (
    <RolesTreeView
      roots={roots}
      initialExpandedItems={toFolderIdsWithChildren(roots)}
      onLoadChildren={onLoadChildren}
    />
  )
}
