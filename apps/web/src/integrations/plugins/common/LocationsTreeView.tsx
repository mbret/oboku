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
import { ItemDirectivesButton } from "./ItemDirectivesButton"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

type RoleChipContent = Pick<ChipProps, "label" | "color">

const ROLE_CHIPS: Record<LibrarySyncItemRole, RoleChipContent | undefined> = {
  shelf: { label: "Shelf", color: "primary" },
  folder: undefined,
  book: undefined,
  ignored: { label: "Ignored", color: "default" },
}

const NOT_A_SHELF_CHIP: RoleChipContent = {
  label: "Not a shelf",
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

const toTopLevelItemsOfLibrary = (nodes: ReadonlyArray<TreeNode>): TreeNode[] =>
  nodes.flatMap(function toItemsOfLibrary(node) {
    if (node.isNotFound) return []

    return node.isGroup ? toTopLevelItemsOfLibrary(node.children) : [node]
  })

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
 * shelf, a folder marked "Not a shelf", or ignored. The folders that come
 * with their children, such as the parents of a pick, start open. The others
 * load their children when opened.
 * - With `removal`, the user can tick the picks and remove them.
 * - With `directives`, the user can set the directives of each item.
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
      toLibrarySyncItemRoles(
        toTopLevelItemsOfLibrary(tree),
        function toTreeItem(node) {
          return {
            name: node.label,
            type: node.type ?? "file",
            directives: findStoredEntry(node.id)?.directives,
            children: node.children,
          }
        },
      ),
      ([node, role]) => [node.id, role],
    ),
  )

  const setDirectivesOf = (id: string, nextDirectives: string[]) => {
    if (!directives) return

    const storedEntry = findStoredEntry(id)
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
        const storedDirectives = findStoredEntry(item.id)?.directives ?? []
        const nameValues = directiveParser.extractDirectivesFromName(item.label)
        const { isNotAShelf } = directiveParser.extractDirectivesOfItem({
          name: item.label,
          directives: storedDirectives,
        })
        const isSynced = role !== undefined
        const isSyncedFolder = role === "shelf" || role === "folder"
        const roleChip =
          isSyncedFolder && isNotAShelf
            ? NOT_A_SHELF_CHIP
            : role && ROLE_CHIPS[role]
        const isLabelFromName =
          (role === "ignored" && nameValues.isIgnored) ||
          (isSyncedFolder && nameValues.isNotAShelf)
        const canSetDirectives = isSynced && !nameValues.isIgnored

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
            {directives && canSetDirectives ? (
              <ItemDirectivesButton
                itemName={item.label}
                itemType={item.type ?? "file"}
                storedDirectives={storedDirectives}
                onChange={function setDirectives(nextDirectives) {
                  setDirectivesOf(item.id, nextDirectives)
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
