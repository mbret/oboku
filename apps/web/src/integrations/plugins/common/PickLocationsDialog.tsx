import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material"
import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import {
  type ChildrenLoader,
  collectSelectedNodes,
  LazyTreeView,
  type TreeNode,
  useLazyTree,
} from "../../../common/FileTreeView"
import { CancelButton } from "../../../common/forms/CancelButton"

export type PickedLocation = { id: string; type: "file" | "folder" }

const toTypeEntry = ({
  id,
  type,
}: Pick<TreeNode, "id" | "type">): [string, TreeNode["type"]] => [id, type]

function isNotSelectable(item: TreeNode) {
  return item.canSelect === false || item.isGroup === true
}

const toIdsInsidePicks = (
  nodes: ReadonlyArray<TreeNode>,
  selectedIds: ReadonlySet<string>,
  isInsidePick = false,
): string[] =>
  nodes.flatMap(function toPickedIdsInside(node) {
    const isPicked = selectedIds.has(node.id)

    return [
      ...(isPicked && isInsidePick ? [node.id] : []),
      ...toIdsInsidePicks(node.children, selectedIds, isInsidePick || isPicked),
    ]
  })

/**
 * Lets the user pick the folders and files that a library sync covers. A pick
 * that is not in the loaded tree stays picked. A pick inside another pick of
 * the loaded tree is dropped. An item with `canSelect: false`, or a group,
 * cannot be picked.
 */
export function PickLocationsDialog({
  initialItems,
  childrenLoader,
  picks,
  onClose,
  onConfirm,
}: {
  initialItems: TreeNode[]
  childrenLoader: ChildrenLoader
  picks: ReadonlyArray<PickedLocation>
  onClose: () => void
  onConfirm: (picks: PickedLocation[]) => void
}) {
  const tree = useLazyTree({ items: initialItems, childrenLoader })
  const [selectedIds, setSelectedIds] = useState(() =>
    picks.map((pick) => pick.id),
  )

  const confirmPicks = () => {
    const typesById = new Map([
      ...picks.map(toTypeEntry),
      ...collectSelectedNodes(tree.items, selectedIds).map(toTypeEntry),
    ])
    const idsInsidePicks = new Set(
      toIdsInsidePicks(tree.items, new Set(selectedIds)),
    )

    onConfirm(
      selectedIds.flatMap(function toPickedLocation(id) {
        if (idsInsidePicks.has(id)) return []

        const type = typesById.get(id)

        return type ? [{ id, type }] : []
      }),
    )
  }

  return (
    <Dialog fullScreen open onClose={onClose}>
      <DialogTitle>
        <Trans>Pick folders and files</Trans>
      </DialogTitle>
      <DialogContent>
        <LazyTreeView
          tree={tree}
          selectedItems={selectedIds}
          onSelectedItemsChange={function selectItems(_event, itemIds) {
            setSelectedIds(itemIds)
          }}
          isItemSelectionDisabled={isNotSelectable}
        />
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onClose} />
        <Button variant="contained" onClick={confirmPicks}>
          <Trans context="confirm the picked locations">Pick</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
