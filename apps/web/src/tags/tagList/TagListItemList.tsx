import { type ComponentProps, memo } from "react"
import { ListItemButton, ListItemIcon, ListItemText } from "@mui/material"
import {
  BlurOnRounded,
  LocalOfferRounded,
  LockRounded,
} from "@mui/icons-material"
import { Trans } from "@lingui/react/macro"
import { useSignalValue } from "reactjrx"
import { useTag } from "../helpers"
import { useTagBookIds } from "../useTagBookIds"
import { BookCount } from "../../books/BookCount"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../../library/books/states"

export const TagListItemList = memo(function TagListItemList({
  id,
  onItemClick,
  ...rest
}: {
  id: string
  onItemClick?: (tag: { _id: string; isProtected: boolean }) => void
} & ComponentProps<typeof ListItemButton>) {
  const { data: tag } = useTag(id)
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )

  const isHidden = !!tag?.isProtected && !isLibraryUnlocked
  const { data: bookIds } = useTagBookIds(id)

  return (
    <ListItemButton onClick={() => tag && onItemClick?.(tag)} {...rest}>
      <ListItemIcon>
        <LocalOfferRounded />
      </ListItemIcon>
      <ListItemText
        primary={tag?.name}
        secondary={
          isHidden ? (
            <Trans>? books</Trans>
          ) : (
            <BookCount count={bookIds?.length} />
          )
        }
      />
      {tag?.isProtected && <LockRounded color="primary" />}
      {tag?.isBlurEnabled && <BlurOnRounded color="primary" />}
    </ListItemButton>
  )
})
