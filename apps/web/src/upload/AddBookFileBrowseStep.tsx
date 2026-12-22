import { Plural, Trans } from "@lingui/react/macro"
import { ArrowBackRounded } from "@mui/icons-material"
import {
  Button,
  DialogActions,
  DialogContent,
  Divider,
  Stack,
  Typography,
} from "@mui/material"
import { memo, useMemo, useState } from "react"
import {
  type ChildrenLoader,
  collectSelectedNodes,
  LazyTreeView,
  type TreeNode,
  useLazyTree,
} from "../common/FileTreeView"
import { CancelButton } from "../common/forms/CancelButton"

export type AddBookFileBrowseStepProps = {
  /** Initial root-level items (e.g. from first listing). */
  initialItems: TreeNode[]
  childrenLoader: ChildrenLoader
  /** Shown under the header (e.g. connector URL). */
  headerSubtitle?: string
  /** Called when user clicks Cancel. */
  onCancel: () => void
  /** Called when user clicks Go back. Without it, the step shows no Go back button. */
  onBack?: () => void
  /** Called when user clicks Add with the selected file nodes. Build payload and call onClose(booksToAdd). */
  onAddBooks: (selectedFiles: TreeNode[]) => void
}

function DefaultHeader({
  selectedCount,
  subtitle,
}: {
  selectedCount: number
  subtitle?: string
}) {
  return (
    <Stack
      sx={{
        gap: 0.5,
      }}
    >
      <Typography variant="subtitle2">
        <Plural
          value={selectedCount}
          one="# file selected"
          other="# files selected"
        />
      </Typography>
      {subtitle && (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
          }}
        >
          {subtitle}
        </Typography>
      )}
    </Stack>
  )
}

/**
 * The add-book file browser of the sources that list a remote tree. The caller
 * gives the items and `childrenLoader`, and builds the books in `onAddBooks`.
 */
export const AddBookFileBrowseStep = memo(function AddBookFileBrowseStep({
  initialItems,
  childrenLoader,
  headerSubtitle,
  onCancel,
  onBack,
  onAddBooks,
}: AddBookFileBrowseStepProps) {
  const tree = useLazyTree({ items: initialItems, childrenLoader })
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const selectedFiles = useMemo(
    () =>
      collectSelectedNodes(tree.items, selectedIds).filter(
        (node) => node.type === "file",
      ),
    [tree.items, selectedIds],
  )
  const selectedFileCount = selectedFiles.length

  return (
    <>
      <DialogContent>
        <Stack
          sx={{
            gap: 2,
            py: 2,
          }}
        >
          <Stack
            direction="row"
            sx={{
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <DefaultHeader
              selectedCount={selectedFiles.length}
              subtitle={headerSubtitle}
            />
          </Stack>
          <Divider />
          <LazyTreeView
            tree={tree}
            selectedItems={selectedIds}
            onSelectedItemsChange={(_e, itemIds) => setSelectedIds(itemIds)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onCancel} />
        {onBack ? (
          <Button
            onClick={onBack}
            startIcon={<ArrowBackRounded />}
            variant="outlined"
          >
            <Trans>Go back</Trans>
          </Button>
        ) : null}
        <Button
          disabled={!selectedFiles.length}
          onClick={() => onAddBooks(selectedFiles)}
          variant="contained"
        >
          <Plural
            value={selectedFileCount}
            _0="Add book"
            one="Add # book"
            other="Add # books"
          />
        </Button>
      </DialogActions>
    </>
  )
})
