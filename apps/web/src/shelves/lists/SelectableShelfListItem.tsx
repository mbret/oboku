import { memo } from "react"
import { Box, ListItemButton, ListItemText } from "@mui/material"
import { Checkbox } from "../../common/Checkbox"
import { useShelf } from "../useShelf"
import { useShelfComputedMetadata } from "../useShelfComputedMetadata"

export const SelectableShelfListItem = memo(function SelectableShelfListItem({
  id,
  onItemClick,
  selected,
}: {
  id: string
  onItemClick?: (tag: string) => void
  selected: boolean
}) {
  const { data } = useShelf({ id })
  const metadata = useShelfComputedMetadata(data)

  return (
    <ListItemButton
      sx={{
        height: `100%`,
      }}
      onClick={() => data && onItemClick?.(data?._id)}
    >
      <ListItemText primary={metadata.displayTitle} />
      <Box
        sx={{
          mr: 1,
        }}
      />
      <Checkbox selected={selected} />
    </ListItemButton>
  )
})
