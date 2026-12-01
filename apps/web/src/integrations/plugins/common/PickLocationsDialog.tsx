import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material"
import { memo, useState } from "react"
import { LazyTreeView, type TreeNode } from "../../../common/FileTreeView"
import { CancelButton } from "../../../common/forms/CancelButton"

export type PickedLocation = { id: string; type: "file" | "folder" }

const toNodesById = (nodes: ReadonlyArray<TreeNode>): Map<string, TreeNode> =>
  new Map(
    nodes.flatMap(function toNodeEntries(node) {
      return [[node.id, node], ...toNodesById(node.children)]
    }),
  )

function isNeverSelectionDisabled() {
  return false
}

/**
 * Lets the user tick the folders and files of a source that a library sync
 * covers. The picks the user cannot see stay picked.
 */
export const PickLocationsDialog = memo(function PickLocationsDialog({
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
    const nodesById = toNodesById(tree)
    const typesOfPicks = new Map(picks.map((pick) => [pick.id, pick.type]))

    onConfirm(
      selectedIds.flatMap(function toPickedLocation(id) {
        const type = nodesById.get(id)?.type ?? typesOfPicks.get(id)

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
          isItemSelectionDisabled={isNeverSelectionDisabled}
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
})
