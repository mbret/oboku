import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Button, Stack, Typography } from "@mui/material"
import { memo } from "react"
import { ResolveLocationsAccessAlert } from "./ResolveLocationsAccessAlert"
import { SOURCE_PICKER_HELPER_TEXT } from "./sourcePickerHelperText"

type ResolveLocationsAccess = {
  isLoading?: boolean
  onAction: () => void
}

export const PickLocationsSection = memo(function PickLocationsSection({
  isLoading = false,
  locationsCount,
  onAction,
  resolveLocationsAccess,
  variant = "outlined",
}: {
  isLoading?: boolean
  locationsCount: number
  onAction: () => void
  resolveLocationsAccess?: ResolveLocationsAccess
  variant?: "contained" | "outlined" | "text"
}) {
  const { i18n } = useLingui()

  return (
    <Stack
      sx={{
        gap: 1,
      }}
    >
      <Button loading={isLoading} onClick={onAction} variant={variant}>
        <Trans>Add folders/files</Trans>
      </Button>
      <Typography variant="caption" align="center">
        <Plural
          value={locationsCount}
          one="You picked # location"
          other="You picked # locations"
        />
      </Typography>
      <Typography variant="caption" align="center" color="text.secondary">
        {i18n._(SOURCE_PICKER_HELPER_TEXT)}
      </Typography>
      {resolveLocationsAccess ? (
        <ResolveLocationsAccessAlert
          isLoading={resolveLocationsAccess.isLoading}
          onAction={resolveLocationsAccess.onAction}
        />
      ) : null}
    </Stack>
  )
})
