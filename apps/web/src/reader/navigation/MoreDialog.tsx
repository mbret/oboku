import { Dialog, DialogContent, useMediaQuery, useTheme } from "@mui/material"
import { memo } from "react"
import { z } from "zod"
import { DialogHeader } from "../../common/dialogs/DialogHeader"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"
import { SettingsList } from "../settings/SettingsList"

const moreDialogOverlay = defineHistoryOverlay("reader-more", z.literal(true))

export const useOpenMoreDialog = () => {
  const { open } = useHistoryOverlay(moreDialogOverlay)

  return function openMoreDialog() {
    open(true)
  }
}

export const MoreDialog = memo(function MoreDialog() {
  const theme = useTheme()
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"))
  const { isOpen, close } = useHistoryOverlay(moreDialogOverlay)

  return (
    <Dialog open={isOpen} onClose={() => close()} fullScreen={fullScreen}>
      <DialogHeader title="More" onClose={() => close()} />
      <DialogContent dividers sx={{ p: 0 }}>
        <SettingsList />
      </DialogContent>
    </Dialog>
  )
})
