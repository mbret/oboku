import { Dialog, DialogTitle, useMediaQuery, useTheme } from "@mui/material"
import type { ReactNode } from "react"

export function AddBookFromConnectorDialog({
  children,
  onClose,
  title,
}: {
  children: ReactNode
  onClose: () => void
  title: string
}) {
  const theme = useTheme()
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"))

  return (
    <Dialog fullScreen={!isDesktop} fullWidth onClose={onClose} open>
      <DialogTitle>{title}</DialogTitle>
      {children}
    </Dialog>
  )
}
