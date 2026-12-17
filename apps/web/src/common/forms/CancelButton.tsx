import { Trans } from "@lingui/react/macro"
import { Button } from "@mui/material"
import type { ComponentProps } from "react"

export const CancelButton = (props: ComponentProps<typeof Button>) => {
  return (
    <Button variant="text" {...props}>
      <Trans>Cancel</Trans>
    </Button>
  )
}
