import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useState } from "react"
import {
  Dialog,
  DialogTitle,
  ListItemText,
  List,
  ListItemIcon,
  ListItemButton,
} from "@mui/material"
import { RadioButtonUnchecked, RadioButtonChecked } from "@mui/icons-material"

type Sorting = "alpha" | "date" | "activity"

export const SortByDialog = ({
  onClose,
  open,
  onChange,
  value = "date",
}: {
  onClose: () => void
  open: boolean
  onChange?: (sort: Sorting) => void
  value?: Sorting
}) => {
  const { t } = useLingui()
  const [innerSorting, setInnerSorting] = useState<Sorting>(value)

  useEffect(() => {
    if (value !== innerSorting) {
      setInnerSorting(value)
    }
  }, [value, innerSorting])

  const onSortChange = (newSorting: Sorting) => {
    onClose()
    setInnerSorting(newSorting)
    onChange?.(newSorting)
  }

  return (
    <Dialog onClose={onClose} open={open}>
      <DialogTitle>
        <Trans>Sort by</Trans>
      </DialogTitle>
      <List>
        <ListItemButton onClick={() => onSortChange("alpha")}>
          <ListItemIcon>
            {innerSorting === "alpha" ? (
              <RadioButtonChecked />
            ) : (
              <RadioButtonUnchecked />
            )}
          </ListItemIcon>
          <ListItemText primary={t`Alphabetical - A > Z`} />
        </ListItemButton>
        <ListItemButton onClick={() => onSortChange("date")}>
          <ListItemIcon>
            {innerSorting === "date" ? (
              <RadioButtonChecked />
            ) : (
              <RadioButtonUnchecked />
            )}
          </ListItemIcon>
          <ListItemText primary={t`Date added`} />
        </ListItemButton>
        <ListItemButton onClick={() => onSortChange("activity")}>
          <ListItemIcon>
            {innerSorting === "activity" ? (
              <RadioButtonChecked />
            ) : (
              <RadioButtonUnchecked />
            )}
          </ListItemIcon>
          <ListItemText primary={t`Recent activity`} />
        </ListItemButton>
      </List>
    </Dialog>
  )
}
