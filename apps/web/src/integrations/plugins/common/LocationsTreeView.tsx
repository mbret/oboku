import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { LockRounded } from "@mui/icons-material"
import { Chip, type ChipProps, styled } from "@mui/material"
import {
  createStoredEntryFinder,
  directives as directiveParser,
  type LibrarySyncItemRole,
  type ShelfFolders,
  toLibrarySyncItemRoles,
} from "@oboku/shared"
import { useState } from "react"
import {
  type ChildrenLoader,
  LazyTreeView,
  type TreeItem,
  type TreeNode,
  useLazyTree,
} from "../../../common/FileTreeView"
import { ItemDirectivesButton } from "./ItemDirectivesButton"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

type RoleChipContent = {
  label: MessageDescriptor
  color: ChipProps["color"]
}

const ROLE_CHIPS: Record<LibrarySyncItemRole, RoleChipContent | undefined> = {
  shelf: {
    label: msg({ message: "Shelf", context: "role of a folder" }),
    color: "primary",
  },
  folder: undefined,
  book: undefined,
  ignored: {
    label: msg({ message: "Ignored", context: "role of a folder or file" }),
    color: "default",
  },
}

const NOT_A_SHELF_CHIP: RoleChipContent = {
  label: msg({ message: "Not a shelf", context: "role of a folder" }),
  color: "default",
}

const DIRECTIVES_OF_GROUP = directiveParser.toDirectives({ isNotAShelf: true })

const VALUES_OF_GROUP = directiveParser.extractDirectives(DIRECTIVES_OF_GROUP)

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
 * shelf, a folder marked "Not a shelf", or ignored. The folders that come
 * with their children, such as the parents of a pick, start open. With
 * `childrenLoader`, the others load their children when opened.
 * - With `removal`, the user can tick the picks and remove them.
 * - With `directives`, the user can set the directives of each item.
 */
export function LocationsTreeView({
  roots,
  childrenLoader,
  removal,
  directives,
  shelfFolders,
}: {
  roots: TreeNode[]
  childrenLoader?: ChildrenLoader
  shelfFolders: ShelfFolders
  removal?: {
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
  }
  directives?: LocationsTreeViewDirectives
}) {
  const { i18n } = useLingui()
  const lazyTree = useLazyTree({
    items: roots,
    defaultExpandedItems: toFolderIdsWithChildren(roots),
    childrenLoader,
  })
  const tree = lazyTree.items
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const findStoredEntry = createStoredEntryFinder({
    entries: directives?.entries ?? [],
    toKey: (entry) => entry.id,
    itemKeys: toNodeIds(tree),
    toLooseKey: directives?.toLooseKey ?? toSameKey,
  })
  const toDirectivesOf = (item: TreeItem) =>
    item.isGroup ? DIRECTIVES_OF_GROUP : findStoredEntry(item.id)?.directives
  const rolesById = new Map(
    Array.from(
      toLibrarySyncItemRoles(
        tree,
        function toTreeItem(node) {
          return {
            name: node.label,
            type: node.type ?? "file",
            directives: toDirectivesOf(node),
            children: node.children,
          }
        },
        { shelfFolders },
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
      tree={lazyTree}
      checkboxSelection={!!removal}
      selectedItems={selectedIds}
      onSelectedItemsChange={function selectLocations(_event, itemIds) {
        setSelectedIds(itemIds)
      }}
      isItemSelectionDisabled={function isNotALocation(item) {
        return !removal?.locationIds.includes(item.id)
      }}
      renderItemEnd={function renderRoleAndDirectives(item) {
        const role = item.isNotFound ? undefined : rolesById.get(item.id)
        const storedDirectives = findStoredEntry(item.id)?.directives ?? []
        const lockedValues = item.isGroup
          ? VALUES_OF_GROUP
          : directiveParser.extractDirectivesFromName(item.label)
        const { isNotAShelf } = directiveParser.extractDirectivesOfItem({
          name: item.label,
          directives: toDirectivesOf(item),
        })
        const isSynced = role !== undefined
        const isSyncedFolder = role === "shelf" || role === "folder"
        const roleChip =
          isSyncedFolder && isNotAShelf
            ? NOT_A_SHELF_CHIP
            : role && ROLE_CHIPS[role]
        const isRoleLocked =
          (role === "ignored" && lockedValues.isIgnored) ||
          (isSyncedFolder && lockedValues.isNotAShelf)
        const canSetDirectives =
          isSynced && !lockedValues.isIgnored && !item.isGroup

        return (
          <>
            {roleChip ? (
              <RoleChip
                size="small"
                label={i18n._(roleChip.label)}
                color={roleChip.color}
                icon={isRoleLocked ? <LockRounded /> : undefined}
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
