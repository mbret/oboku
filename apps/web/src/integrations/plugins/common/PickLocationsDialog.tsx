import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material"
import { useState } from "react"
import {
  collectSelectedNodes,
  LazyTreeView,
  type TreeNode,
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
 * the loaded tree is dropped. An item with `canSelect: false`, or a group, cannot
 * be picked.
 */
export function PickLocationsDialog({
  initialItems,
  onLoadChildren,
  picks,
  onClose,
  onConfirm,
}: {
  initialItems: TreeNode[]
  onLoadChildren: (nodeId: string) => Promise<TreeNode[]>
  picks: ReadonlyArray<PickedLocation>
  onClose: () => void
  onConfirm: (picks: PickedLocation[]) => void
}) {
  const [tree, setTree] = useState<TreeNode[]>([])
  const [selectedIds, setSelectedIds] = useState(() =>
    picks.map((pick) => pick.id),
  )

  const confirmPicks = () => {
    const typesById = new Map([
      ...picks.map(toTypeEntry),
      ...collectSelectedNodes(tree, selectedIds).map(toTypeEntry),
    ])
    const idsInsidePicks = new Set(toIdsInsidePicks(tree, new Set(selectedIds)))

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
      <DialogTitle>Pick folders and files</DialogTitle>
      <DialogContent>
        <LazyTreeView
          initialItems={initialItems}
          onLoadChildren={onLoadChildren}
          onTreeChange={setTree}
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
          Pick
        </Button>
      </DialogActions>
    </Dialog>
  )
}
