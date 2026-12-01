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

function isNeverSelectionDisabled() {
  return false
}

/**
 * Lets the user pick the folders and files that a library sync covers. A pick
 * that is not in the loaded tree stays picked.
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

    onConfirm(
      selectedIds.flatMap(function toPickedLocation(id) {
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
}
