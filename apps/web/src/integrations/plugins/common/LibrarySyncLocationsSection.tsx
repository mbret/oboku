import {
  Button,
  Checkbox,
  FormControlLabel,
  FormHelperText,
  Stack,
  Typography,
} from "@mui/material"
import type { ReactNode } from "react"
import type { TreeNode } from "../../../common/FileTreeView"
import {
  LocationsTreeView,
  type LocationsTreeViewDirectives,
} from "./LocationsTreeView"

/**
 * The locations of a library sync: an optional Everything checkbox, the
 * picks, and a tree view of what the library will hold. `children` holds the
 * source's own controls, such as its sign-in.
 */
export function LibrarySyncLocationsSection({
  everything,
  locationsCount,
  onPick,
  isPickDisabled,
  error,
  tree,
  children,
}: {
  everything?: { isChecked: boolean; onChange: (isChecked: boolean) => void }
  locationsCount: number
  onPick: () => void
  isPickDisabled: boolean
  error?: string
  tree?: {
    roots: TreeNode[]
    onLoadChildren: (nodeId: string) => Promise<TreeNode[]>
    locationIds: ReadonlyArray<string>
    onRemoveLocations: (locationIds: string[]) => void
    directives?: LocationsTreeViewDirectives
  }
  children?: ReactNode
}) {
  const isEverythingChecked = everything?.isChecked ?? false

  return (
    <Stack sx={{ gap: 1 }}>
      <Typography variant="subtitle2">Locations to sync</Typography>
      {children}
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
        disabled={isPickDisabled || isEverythingChecked}
        onClick={onPick}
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
      {tree ? (
        <LocationsTreeView
          roots={tree.roots}
          onLoadChildren={tree.onLoadChildren}
          {...(tree.directives ? { directives: tree.directives } : {})}
          removal={
            isEverythingChecked
              ? undefined
              : {
                  locationIds: tree.locationIds,
                  onRemoveLocations: tree.onRemoveLocations,
                }
          }
        />
      ) : null}
    </Stack>
  )
}
