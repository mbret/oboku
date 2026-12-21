import { Trans } from "@lingui/react/macro"
import { Alert, Button } from "@mui/material"
import { memo } from "react"

export const ResolveLocationsAccessAlert = memo(
  function ResolveLocationsAccessAlert({
    isLoading = false,
    onAction,
  }: {
    isLoading?: boolean
    onAction: () => void
  }) {
    return (
      <Alert
        severity="warning"
        action={
          <Button loading={isLoading} size="small" onClick={onAction}>
            <Trans>Grant</Trans>
          </Button>
        }
      >
        <Trans>
          oboku cannot open some saved locations. Grant access to try again.
        </Trans>
      </Alert>
    )
  },
)
