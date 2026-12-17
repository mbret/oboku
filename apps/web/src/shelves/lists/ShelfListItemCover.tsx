import { useLingui } from "@lingui/react/macro"
import { memo, useState } from "react"
import { Box, useTheme, Stack, Chip } from "@mui/material"
import { StyleRounded } from "@mui/icons-material"
import { useShelf } from "../useShelf"
import { ShelfListItemBookCovers } from "./ShelfListItemBookCovers"
import { getShelfComputedMetadata } from "../getShelfComputedMetadata"
import { ShelfListItemProgress } from "./ShelfListItemProgress"
import { useShelfReadingProgress } from "../useShelfReadingProgress"
import { useShelfCoverUri } from "../useShelfCoverUri"
import { StatusChip } from "../series/StatusChip"
import { useConfig } from "../../config/useConfig"

const DefaultBackground = () => {
  const theme = useTheme()

  return (
    <Box
      style={{
        backgroundColor: theme.palette.grey[300],
        height: "50%",
        width: "100%",
        borderTopLeftRadius: "50%",
        borderTopRightRadius: "50%",
        alignSelf: "flex-end",
        position: "absolute",
        bottom: 0,
        left: 0,
      }}
    />
  )
}

export const ShelfListItemCover = memo(function ShelfListItemCover({
  id,
  showSeriesChip = true,
}: {
  id: string
  showSeriesChip?: boolean
}) {
  const { t } = useLingui()
  const { data: config } = useConfig()
  const { data: item } = useShelf({
    id,
  })
  const metadata = getShelfComputedMetadata(item)
  const isSeries = item?.type === "series"
  const readingProgress = useShelfReadingProgress({ id })
  const { uri: coverUri } = useShelfCoverUri(item)
  const [bgLoaded, setBgLoaded] = useState<string | null>(null)

  return (
    <Stack
      sx={{
        width: "100%",
        justifyContent: "center",
        bgcolor: "grey.200",
        flex: 1,
        borderRadius: 2,
        overflow: "hidden",
        position: "relative",
        alignItems: "center",

        ...(id === config?.SHELF_EMPTY_ID && {
          opacity: 0.5,
        }),
      }}
    >
      {bgLoaded && bgLoaded === coverUri ? null : <DefaultBackground />}
      {!!coverUri && (
        <Box
          component="img"
          src={coverUri}
          onLoad={() => setBgLoaded(coverUri)}
          sx={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "100%",
            opacity: 0.3,
            objectFit: "cover",
            objectPosition: "center center",
          }}
        />
      )}
      <ShelfListItemBookCovers id={id} />
      {id !== config?.SHELF_EMPTY_ID && (
        <>
          <ShelfListItemProgress progress={(readingProgress ?? 0) * 100} />
          {isSeries && (
            <>
              {showSeriesChip && (
                <Chip
                  label={t`Series`}
                  color="primary"
                  size="small"
                  icon={<StyleRounded />}
                  sx={{
                    position: "absolute",
                    left: 0,
                    bottom: 0,
                    m: 1,
                  }}
                />
              )}
              <StatusChip
                rating={metadata.rating}
                status={metadata.status}
                sx={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  m: 1,
                }}
              />
            </>
          )}
        </>
      )}
    </Stack>
  )
})
