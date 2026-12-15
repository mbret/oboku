import {
  Button,
  Checkbox,
  FormControlLabel,
  FormHelperText,
  Stack,
  styled,
  Typography,
} from "@mui/material"
import type { TreeNode } from "../../../common/FileTreeView"
import {
  LocationsTreeView,
  type LocationsTreeViewDirectives,
} from "./LocationsTreeView"
import { type PickedLocation, PickLocationsDialog } from "./PickLocationsDialog"
import type { LibrarySyncConnection } from "./useLibrarySyncConnection"

const TreeViewStack = styled(Stack)(function styleTreeViewStack({ theme }) {
  return {
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: theme.shape.borderRadius,
    padding: theme.spacing(1),
  }
})

const ConnectStack = styled(Stack)(function styleConnectStack({ theme }) {
  return {
    alignItems: "center",
    gap: theme.spacing(2),
    padding: theme.spacing(3, 2),
    textAlign: "center",
  }
})

/**
 * The locations of a library sync: an optional Everything checkbox, the
 * picker, and a tree view of what the library will hold, in a frame. Until
 * the source is connected, the frame invites the user to connect.
 */
export function LibrarySyncLocationsSection({
  everything,
  locationsCount,
  error,
  connection,
  connectError,
  picker,
  tree,
}: {
  everything?: { isChecked: boolean; onChange: (isChecked: boolean) => void }
  locationsCount: number
  error?: string
  connection: Pick<
    LibrarySyncConnection,
    | "isDisabled"
    | "isConnecting"
    | "connect"
    | "openPicker"
    | "isPickerOpen"
    | "closePicker"
  >
  connectError?: string
  /** The content of the picker, once the source is connected. */
  picker?: {
    initialItems: TreeNode[]
    onLoadChildren: (nodeId: string) => Promise<TreeNode[]>
    picks: ReadonlyArray<PickedLocation>
    onConfirm: (picks: PickedLocation[]) => void
  }
  tree?: {
    roots: TreeNode[]
    onLoadChildren: (nodeId: string) => Promise<TreeNode[]>
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
    directives?: LocationsTreeViewDirectives
  }
}) {
  const isEverythingChecked = everything?.isChecked ?? false

  return (
    <Stack sx={{ gap: 1 }}>
      <Typography variant="subtitle2">Locations to sync</Typography>
      {everything ? (
        <Stack>
          <FormControlLabel
            control={
              <Checkbox
                checked={everything.isChecked}
                onChange={function checkEverything(_event, isChecked) {
                  everything.onChange(isChecked)
                }}
              />
            }
            label="Everything"
          />
          <FormHelperText>
            Each sync takes everything this connector reaches, including what
            you add later. The tree below shows only the folders you open.
          </FormHelperText>
        </Stack>
      ) : null}
      <Button
        variant="outlined"
        disabled={connection.isDisabled || isEverythingChecked}
        loading={connection.isConnecting}
        onClick={connection.openPicker}
      >
        Pick folders and files
      </Button>
      {isEverythingChecked ? null : (
        <Typography variant="caption" align="center">
          You picked {locationsCount} location(s)
        </Typography>
      )}
      {error ? (
        <Typography color="error" variant="caption">
          {error}
        </Typography>
      ) : null}
      <TreeViewStack>
        {tree ? (
          <LocationsTreeView
            roots={tree.roots}
            onLoadChildren={tree.onLoadChildren}
            directives={tree.directives}
            removal={
              isEverythingChecked
                ? undefined
                : {
                    locationIds: tree.locationIds,
                    onRemoveLocations: tree.onRemoveLocations,
                  }
            }
          />
        ) : (
          <ConnectStack>
            <Typography
              variant="body2"
              sx={{ color: connectError ? "error.main" : "text.secondary" }}
            >
              {connectError ??
                "Connect to see the tree of what this sync covers, and to pick folders and files."}
            </Typography>
            <Button
              variant="contained"
              disabled={connection.isDisabled}
              loading={connection.isConnecting}
              onClick={connection.connect}
            >
              Connect
            </Button>
          </ConnectStack>
        )}
      </TreeViewStack>
      {connection.isPickerOpen && picker ? (
        <PickLocationsDialog
          initialItems={picker.initialItems}
          onLoadChildren={picker.onLoadChildren}
          picks={picker.picks}
          onClose={connection.closePicker}
          onConfirm={function pickLocations(picks) {
            picker.onConfirm(picks)
            connection.closePicker()
          }}
        />
      ) : null}
    </Stack>
  )
}
