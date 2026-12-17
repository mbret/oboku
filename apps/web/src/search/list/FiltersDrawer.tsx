import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { Drawer, List, ListItemText, ListItemButton } from "@mui/material"
import { type SignalValue, useSignalValue } from "reactjrx"
import { searchListActionsToolbarSignal } from "./states"

const notInterestedContentsLabels: Record<
  SignalValue<typeof searchListActionsToolbarSignal>["notInterestedContents"],
  MessageDescriptor
> = {
  none: msg({ message: "None", context: "not interested contents" }),
  with: msg({ message: "Yes", context: "not interested contents" }),
  only: msg({ message: "Only", context: "not interested contents" }),
}

export const FiltersDrawer = memo(function FiltersDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const { notInterestedContents } = useSignalValue(
    searchListActionsToolbarSignal,
  )

  return (
    <Drawer anchor="bottom" open={open} onClose={onClose}>
      <div role="presentation">
        <List>
          <ListItemButton
            onClick={() =>
              searchListActionsToolbarSignal.update((state) => ({
                ...state,
                notInterestedContents:
                  state.notInterestedContents === "none"
                    ? ("with" as const)
                    : state.notInterestedContents === "with"
                      ? ("only" as const)
                      : ("none" as const),
              }))
            }
          >
            <ListItemText
              primary={t`Show not interested contents`}
              secondary={i18n._(
                notInterestedContentsLabels[notInterestedContents],
              )}
            />
          </ListItemButton>
        </List>
      </div>
    </Drawer>
  )
})
