import { Chip, styled } from "@mui/material"
import { type LibrarySyncItemRole, toLibrarySyncItemRoles } from "@oboku/shared"
import { memo, useState } from "react"
import { LazyTreeView, type TreeNode } from "../../../common/FileTreeView"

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
 * opened.
 */
export const LocationsTreeView = memo(function LocationsTreeView({
  roots,
  onLoadChildren,
}: {
  roots: TreeNode[]
  onLoadChildren: (nodeId: string) => Promise<TreeNode[]>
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
      initialExpandedItems={toFolderIdsWithChildren(roots)}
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
})
