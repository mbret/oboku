import { Plural, Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  Checkbox,
  FormControlLabel,
  FormHelperText,
  Stack,
  styled,
  Typography,
} from "@mui/material"
import type { ShelfFolders } from "@oboku/shared"
import type { ChildrenLoader, TreeNode } from "../../../common/FileTreeView"
import {
  LocationsTreeView,
  type LocationsTreeViewDirectives,
} from "./LocationsTreeView"
import { ResolveLocationsAccessAlert } from "./ResolveLocationsAccessAlert"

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
 * picks, and a tree view of what the library will hold, in a frame. Until the
 * source is connected, the frame invites the user to connect.
 */
export function LibrarySyncLocationsSection({
  everything,
  locationsCount,
  onPick,
  isPickDisabled,
  isPickPending,
  pickHelperText,
  grantAccess,
  error,
  tree,
  connect,
}: {
  everything?: { isChecked: boolean; onChange: (isChecked: boolean) => void }
  locationsCount: number
  /** Opens the picker, and connects first when the source is not connected. */
  onPick: () => void
  isPickDisabled: boolean
  isPickPending: boolean
  pickHelperText?: string
  /** Asks the user for access to the locations that the source does not find. */
  grantAccess?: { onGrant: () => void; isGranting: boolean }
  error?: string
  tree?: {
    roots: TreeNode[]
    childrenLoader?: ChildrenLoader
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
    directives?: LocationsTreeViewDirectives
    shelfFolders: ShelfFolders
  }
  connect: {
    onConnect: () => void
    isConnecting: boolean
    isDisabled: boolean
    error?: string
  }
}) {
  const { t } = useLingui()
  const isEverythingChecked = everything?.isChecked ?? false

  return (
    <Stack sx={{ gap: 1 }}>
      <Typography variant="subtitle2">
        <Trans>Locations to sync</Trans>
      </Typography>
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
            label={t({
              message: "Everything",
              context: "locations of a library sync",
            })}
          />
          <FormHelperText>
            <Trans>
              Each sync takes all the folders and files that oboku reaches,
              including what you add later. The tree below shows only the
              folders you open.
            </Trans>
          </FormHelperText>
        </Stack>
      ) : null}
      <Button
        variant="outlined"
        disabled={isPickDisabled || isEverythingChecked}
        loading={connect.isConnecting || isPickPending}
        onClick={onPick}
      >
        <Trans>Pick folders and files</Trans>
      </Button>
      {isEverythingChecked ? null : (
        <Typography variant="caption" align="center">
          <Plural
            value={locationsCount}
            one="You picked # location"
            other="You picked # locations"
          />
        </Typography>
      )}
      {pickHelperText ? (
        <FormHelperText>{pickHelperText}</FormHelperText>
      ) : null}
      {error ? (
        <Typography color="error" variant="caption">
          {error}
        </Typography>
      ) : null}
      {grantAccess ? (
        <ResolveLocationsAccessAlert
          isLoading={grantAccess.isGranting}
          onAction={grantAccess.onGrant}
        />
      ) : null}
      <TreeViewStack>
        {tree ? (
          <LocationsTreeView
            roots={tree.roots}
            childrenLoader={tree.childrenLoader}
            directives={tree.directives}
            shelfFolders={tree.shelfFolders}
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
              sx={{ color: connect.error ? "error.main" : "text.secondary" }}
            >
              {connect.error ??
                t`Connect to see the tree of what this sync covers, and to pick folders and files.`}
            </Typography>
            <Button
              variant="contained"
              disabled={connect.isDisabled}
              loading={connect.isConnecting}
              onClick={connect.onConnect}
            >
              <Trans>Connect</Trans>
            </Button>
          </ConnectStack>
        )}
      </TreeViewStack>
    </Stack>
  )
}
