import { LockRounded } from "@mui/icons-material"
import { Chip, type ChipProps, styled } from "@mui/material"
import {
  createStoredEntryFinder,
  directives as directiveParser,
  type LibrarySyncItemRole,
  toLibrarySyncItemRoles,
} from "@oboku/shared"
import { useState } from "react"
import {
  LazyTreeView,
  type LazyTreeViewProps,
  type TreeNode,
} from "../../../common/FileTreeView"
import { FolderDirectivesButton } from "./FolderDirectivesButton"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

type RoleChipContent = Pick<ChipProps, "label" | "color">

const ROLE_CHIPS: Record<LibrarySyncItemRole, RoleChipContent | undefined> = {
  shelf: { label: "Collection", color: "primary" },
  folder: undefined,
  book: undefined,
  ignored: { label: "Ignored", color: "default" },
}

const NOT_A_COLLECTION_CHIP: RoleChipContent = {
  label: "Not a collection",
  color: "default",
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
  /** The key of an id that names the same item in any spelling, such as a path in any case. */
  toLooseKey?: (id: string) => string
  onChange: (entries: DirectivesEntry[]) => void
}

/**
 * Shows each item that a library sync covers as it will be in the library: a
 * shelf, a folder marked "Not a collection", or ignored. The folders that come
 * with their children, such as the parents of a pick, start open. The others
 * load their children when opened.
 * - With `removal`, the user can tick the picks and remove them.
 * - With `directives`, the user can mark a folder as not a collection.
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
  const rolesById = new Map(
    Array.from(
      toLibrarySyncItemRoles(tree, function toTreeItem(node) {
        return {
          name: node.label,
          type: node.type ?? "file",
          directives: findStoredEntry(node.id)?.directives,
          children: node.children,
        }
      }),
      ([node, role]) => [node.id, role],
    ),
  )

  const toggleNotACollectionOf = (id: string) => {
    if (!directives) return

    const storedEntry = findStoredEntry(id)
    const storedDirectives = storedEntry?.directives ?? []
    const otherDirectives = storedDirectives.filter(
      (directive) => directive !== directiveParser.NO_COLLECTION_DIRECTIVE,
    )
    const isStoredAsNotACollection =
      otherDirectives.length < storedDirectives.length
    const nextDirectives = isStoredAsNotACollection
      ? otherDirectives
      : [...otherDirectives, directiveParser.NO_COLLECTION_DIRECTIVE]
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
        const nameDirectives = directiveParser.toDirectivesOfName(item.label)
        const { isNotACollection } = directiveParser.extractDirectives([
          ...nameDirectives,
          ...(findStoredEntry(item.id)?.directives ?? []),
        ])
        const {
          isNotACollection: isNotACollectionInName,
          isIgnored: isIgnoredInName,
        } = directiveParser.extractDirectives(nameDirectives)
        const isSyncedFolder =
          item.type === "folder" && role !== undefined && role !== "ignored"
        const roleChip =
          isSyncedFolder && isNotACollection
            ? NOT_A_COLLECTION_CHIP
            : role && ROLE_CHIPS[role]
        const isLabelFromName =
          (role === "ignored" && isIgnoredInName) ||
          (isSyncedFolder && isNotACollectionInName)

        return (
          <>
            {roleChip ? (
              <RoleChip
                size="small"
                label={roleChip.label}
                color={roleChip.color}
                icon={isLabelFromName ? <LockRounded /> : undefined}
              />
            ) : null}
            {directives && isSyncedFolder ? (
              <FolderDirectivesButton
                folderName={item.label}
                isNotACollection={isNotACollection}
                isNotACollectionInName={isNotACollectionInName}
                onToggleNotACollection={function toggleNotACollection() {
                  toggleNotACollectionOf(item.id)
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
