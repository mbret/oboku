import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import AppBar from "@mui/material/AppBar"
import Toolbar from "@mui/material/Toolbar"
import Typography from "@mui/material/Typography"
import IconButton from "@mui/material/IconButton"
import { ArrowBackIosRounded, CloseRounded } from "@mui/icons-material"

export const DialogTopBar = memo(function DialogTopBar({
  title,
  onClose,
  hasBackNavigation = false,
}: {
  title?: string
  onClose: () => void
  hasBackNavigation?: boolean
}) {
  const { t } = useLingui()

  return (
    <AppBar position="static" elevation={0} color="transparent">
      <Toolbar>
        <IconButton
          edge="start"
          color="inherit"
          onClick={onClose}
          aria-label={t`Close`}
          size="large"
        >
          {hasBackNavigation ? <ArrowBackIosRounded /> : <CloseRounded />}
        </IconButton>
        <Typography
          variant="h6"
          style={{
            flexGrow: 1,
          }}
          noWrap
        >
          {title}
        </Typography>
      </Toolbar>
    </AppBar>
  )
})
