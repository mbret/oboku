import { CheckRounded, LockRounded, TuneRounded } from "@mui/icons-material"
import {
  Chip,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  styled,
} from "@mui/material"
import {
  directives as directiveParser,
  type LibrarySyncItemRole,
  toLibrarySyncItemRoles,
} from "@oboku/shared"
import { useState } from "react"
import {
  LazyTreeView,
  type LazyTreeViewProps,
  type TreeItem,
  type TreeNode,
} from "../../../common/FileTreeView"
import { TreeActionsSection } from "./TreeActionsSection"

const RoleChip = styled(Chip)(function styleRoleChip({ theme }) {
  return { marginLeft: theme.spacing(1) }
})

const DirectivesIconButton = styled(IconButton)(
  function styleDirectivesIconButton({ theme }) {
    return { marginLeft: theme.spacing(0.5) }
  },
)

const ROLE_LABELS: Record<LibrarySyncItemRole, string | undefined> = {
  root: "Root",
  aboveRoot: undefined,
  collection: "Collection",
  folder: undefined,
  book: undefined,
  ignored: "Ignored",
}

const ROOT_DIRECTIVE = "root"

const toFolderIdsWithChildren = (nodes: ReadonlyArray<TreeNode>): string[] =>
  nodes.flatMap(function toIdsWithChildren(node) {
    return node.children.length > 0
      ? [node.id, ...toFolderIdsWithChildren(node.children)]
      : []
  })

/** Whether the name of the item, not the library sync, gives it its role. */
const isRoleFromName = (item: TreeItem, role: LibrarySyncItemRole) => {
  const { isRoot, isIgnored } = directiveParser.extractDirectivesFromName(
    item.label,
  )

  return (role === "root" && isRoot) || (role === "ignored" && isIgnored)
}

export type LocationsTreeViewDirectives = {
  /** The directives that the library sync stores for each item, by item id. */
  byId: ReadonlyMap<string, ReadonlyArray<string>>
  /** The items that hold a stored root at any depth, loaded or not. */
  idsHoldingRoot: ReadonlySet<string>
  onChange: (itemId: string, directives: string[]) => void
}

/**
 * Shows each item that a library sync covers as it will be in the library: a
 * root, a collection, or ignored. The folders that come with their children,
 * such as the parents of a pick, start open. The others load their children
 * when opened.
 * - With `removal`, the user can tick the picks and remove them.
 * - With `directives`, the user can set a folder as the root.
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
  const [directivesMenu, setDirectivesMenu] = useState<
    { anchorEl: HTMLElement; item: TreeItem } | undefined
  >(undefined)
  const rolesById = new Map(
    Array.from(
      toLibrarySyncItemRoles(tree, function toTreeItem(node) {
        return {
          name: node.label,
          type: node.type ?? "file",
          directives: directives?.byId.get(node.id),
          holdsRoot: directives?.idsHoldingRoot.has(node.id),
          children: node.children,
        }
      }),
      ([node, role]) => [node.id, role],
    ),
  )

  const menuItem = directivesMenu?.item
  const storedDirectivesOfMenuItem = menuItem
    ? (directives?.byId.get(menuItem.id) ?? [])
    : []
  const isMenuItemRootInName = menuItem
    ? directiveParser.extractDirectivesFromName(menuItem.label).isRoot
    : false
  const isMenuItemRoot =
    isMenuItemRootInName ||
    directiveParser.extractDirectives(storedDirectivesOfMenuItem).isRoot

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
        const isFolder = item.type === "folder"

        return (
          <>
            {label && role ? (
              <RoleChip
                size="small"
                label={label}
                {...(isRoleFromName(item, role)
                  ? { icon: <LockRounded /> }
                  : {})}
              />
            ) : null}
            {directives && isFolder ? (
              <DirectivesIconButton
                size="small"
                aria-label={`Directives of ${item.label}`}
                onClick={function openDirectivesMenu(event) {
                  event.stopPropagation()
                  setDirectivesMenu({ anchorEl: event.currentTarget, item })
                }}
              >
                <TuneRounded fontSize="small" />
              </DirectivesIconButton>
            ) : null}
          </>
        )
      }}
    />
  )

  const directivesControl = directives ? (
    <Menu
      anchorEl={directivesMenu?.anchorEl}
      open={!!directivesMenu}
      onClose={function closeDirectivesMenu() {
        setDirectivesMenu(undefined)
      }}
    >
      <MenuItem
        disabled={isMenuItemRootInName}
        onClick={function toggleRoot() {
          if (!menuItem) return

          const otherDirectives = storedDirectivesOfMenuItem.filter(
            (directive) => directive !== ROOT_DIRECTIVE,
          )

          directives.onChange(
            menuItem.id,
            isMenuItemRoot
              ? otherDirectives
              : [...otherDirectives, ROOT_DIRECTIVE],
          )
          setDirectivesMenu(undefined)
        }}
      >
        <ListItemIcon>
          {isMenuItemRoot ? <CheckRounded fontSize="small" /> : null}
        </ListItemIcon>
        <ListItemText
          primary="Root"
          secondary="Its folders become the collections"
        />
      </MenuItem>
    </Menu>
  ) : null

  if (!removal) {
    return (
      <>
        {treeView}
        {directivesControl}
      </>
    )
  }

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
      {directivesControl}
    </TreeActionsSection>
  )
}
