import { LockRounded } from "@mui/icons-material"
import { Chip, styled } from "@mui/material"
import {
  createStoredEntryFinder,
  directives as directiveParser,
  type LibrarySyncItemRole,
  toLibrarySyncItemRoles,
} from "@oboku/shared"
import { useState } from "react"
import {
  isFolderNotLoaded,
  LazyTreeView,
  type LazyTreeViewProps,
  type TreeNode,
} from "../../../common/FileTreeView"
import { FolderDirectivesButton } from "./FolderDirectivesButton"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

const ROLE_LABELS: Record<LibrarySyncItemRole, string | undefined> = {
  root: "Root",
  aboveRoot: undefined,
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

type DirectivesEntry = { id: string; directives: ReadonlyArray<string> }

const toNodeIds = (nodes: ReadonlyArray<TreeNode>): string[] =>
  nodes.flatMap((node) => [node.id, ...toNodeIds(node.children)])

const toSameKey = (id: string) => id

export type LocationsTreeViewDirectives = {
  /** The directives that the library sync stores, for the items it covers. */
  entries: ReadonlyArray<DirectivesEntry>
  /** The ids of the folders above an item, from the top of the tree. */
  toAncestorIds: (id: string) => string[]
  /** The key of an id that names the same item in any spelling, such as a path in any case. */
  toLooseKey?: (id: string) => string
  onChange: (entries: DirectivesEntry[]) => void
}

/**
 * Shows each item that a library sync covers as it will be in the library: a
 * root, a collection, or ignored. The folders that come with their children,
 * such as the parents of a pick, start open. The others load their children
 * when opened.
 * - With `removal`, the user can tick the picks and remove them.
 * - With `directives`, the user can set a folder as the root. A stored root
 *   in a folder not loaded yet counts for the folders above it.
 */
export function LocationsTreeView({
  roots,
  onLoadChildren,
  removal,
  directives,
}: {
  roots: TreeNode[]
  onLoadChildren: LazyTreeViewProps["onLoadChildren"]
  removal?: {
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
  }
  directives?: LocationsTreeViewDirectives
}) {
  const [tree, setTree] = useState(roots)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const findStoredEntry = createStoredEntryFinder({
    entries: directives?.entries ?? [],
    toKey: (entry) => entry.id,
    itemKeys: toNodeIds(tree),
    toLooseKey: directives?.toLooseKey ?? toSameKey,
  })
  const idsAboveStoredRoot = new Set(
    directives?.entries
      .filter(
        (entry) => directiveParser.extractDirectives(entry.directives).isRoot,
      )
      .flatMap((entry) => directives.toAncestorIds(entry.id)),
  )
  const rolesById = new Map(
    Array.from(
      toLibrarySyncItemRoles(tree, function toTreeItem(node) {
        return {
          name: node.label,
          type: node.type ?? "file",
          directives: findStoredEntry(node.id)?.directives,
          isAboveRoot:
            isFolderNotLoaded(node) && idsAboveStoredRoot.has(node.id),
          children: node.children,
        }
      }),
      ([node, role]) => [node.id, role],
    ),
  )

  const toggleRootOf = (id: string, isRoot: boolean) => {
    if (!directives) return

    const storedEntry = findStoredEntry(id)
    const otherDirectives = (storedEntry?.directives ?? []).filter(
      (directive) => directive !== directiveParser.ROOT_DIRECTIVE,
    )
    const nextDirectives = isRoot
      ? otherDirectives
      : [...otherDirectives, directiveParser.ROOT_DIRECTIVE]
    const otherEntries = directives.entries.filter(
      (entry) => entry !== storedEntry,
    )

    directives.onChange(
      nextDirectives.length > 0
        ? [...otherEntries, { id, directives: nextDirectives }]
        : otherEntries,
    )
  }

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
      renderItemEnd={function renderRoleAndDirectives(item) {
        const role = rolesById.get(item.id)
        const label = role && ROLE_LABELS[role]
        const nameDirectives = directiveParser.extractDirectivesFromName(
          item.label,
        )
        const isRoleFromName =
          (role === "root" && nameDirectives.isRoot) ||
          (role === "ignored" && nameDirectives.isIgnored)
        const isSyncedFolder =
          item.type === "folder" && role !== undefined && role !== "ignored"

        return (
          <>
            {label ? (
              <RoleChip
                size="small"
                label={label}
                icon={isRoleFromName ? <LockRounded /> : undefined}
              />
            ) : null}
            {directives && isSyncedFolder ? (
              <FolderDirectivesButton
                folderName={item.label}
                isRoot={role === "root"}
                isRootInName={nameDirectives.isRoot}
                onToggleRoot={function toggleRoot() {
                  toggleRootOf(item.id, role === "root")
                }}
              />
            ) : null}
          </>
        )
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
