import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import {
  IconButton,
  ListItemButton as MuiListItemButton,
  ListItemText,
  styled,
  Stack,
  ListItem,
  type ListItemProps,
} from "@mui/material"
import { LockRounded, MoreVert } from "@mui/icons-material"
import { ShelfListItemCover } from "./ShelfListItemCover"
import { shelfActionsDrawerOverlay } from "../ShelfActionsDrawer/ShelfActionsDrawer"
import { useHistoryOverlay } from "../../navigation/historyOverlays"
import { getShelfComputedMetadata } from "../getShelfComputedMetadata"
import { useShelf } from "../useShelf"
import { useShelfDisplayTitle } from "../useShelfDisplayTitle"
import { useConfig } from "../../config/useConfig"
import { generatePath, useNavigate } from "react-router"
import { ROUTES } from "../../navigation/routes"
import { selectHeldIds, useBookIds } from "../../books/states"
import { BookCount } from "../../books/BookCount"

const ListItemButton = styled(MuiListItemButton)(({ theme }) => ({
  padding: theme.spacing(2),
}))

const LockIconSpan = styled("span")(({ theme }) => ({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "0 0 auto",
  boxSizing: "border-box",
  verticalAlign: "middle",
  padding: 12,
  color: theme.palette.action.active,
}))

export const ShelfListItem = memo(function ShelfListItem({
  id,
  showSeriesChip,
  ...rest
}: {
  id: string
  showSeriesChip?: boolean
} & ListItemProps) {
  const { t } = useLingui()
  const { data: config } = useConfig()
  const { data: item } = useShelf({
    id,
  })
  const navigate = useNavigate()
  const metadata = getShelfComputedMetadata(item)
  const { open: openActionDrawer } = useHistoryOverlay(
    shelfActionsDrawerOverlay,
  )
  const title = useShelfDisplayTitle(metadata.title)
  const isEmptyShelf = id === config?.SHELF_EMPTY_ID
  const { data: heldBookIds } = useBookIds({
    select: selectHeldIds(item?.books),
  })

  return (
    <ListItem
      onClick={() => {
        if (item) {
          navigate(generatePath(ROUTES.SHELF_DETAILS, { id: item._id }))
        }
      }}
      component="div"
      disablePadding
      dense
      {...rest}
    >
      <ListItemButton
        disableGutters
        sx={{
          display: "flex",
          flexDirection: "column",
          alignSelf: "stretch",
        }}
      >
        <ShelfListItemCover id={id} showSeriesChip={showSeriesChip} />
        <Stack
          direction="row"
          onClick={(e) => {
            if (!isEmptyShelf) {
              e.stopPropagation()
              openActionDrawer({ shelfId: id })
            }
          }}
          sx={{
            width: "100%",
            alignItems: "center",
          }}
        >
          <ListItemText
            primary={title ?? `\u00a0`}
            secondary={<BookCount count={heldBookIds?.length} />}
            slotProps={{
              primary: {
                sx: {
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  textOverflow: "ellipsis",
                },
              },
            }}
          />

          {isEmptyShelf ? (
            <LockIconSpan
              role="img"
              aria-label={t`This shelf cannot be edited`}
            >
              <LockRounded />
            </LockIconSpan>
          ) : (
            <IconButton
              aria-label={t`More actions`}
              disableFocusRipple
              disableRipple
              disableTouchRipple
              size="large"
            >
              <MoreVert />
            </IconButton>
          )}
        </Stack>
      </ListItemButton>
    </ListItem>
  )
})
