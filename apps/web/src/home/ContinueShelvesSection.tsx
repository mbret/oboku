import { Trans } from "@lingui/react/macro"
import { memo, useMemo } from "react"
import { Typography, Box } from "@mui/material"
import { useContinueShelves } from "./useContinueShelves"
import { HomeShelfList } from "./HomeShelfList"

export const ContinueShelvesSection = memo(function ContinueShelvesSection() {
  const { data: shelves } = useContinueShelves()
  const shelfIds = useMemo(() => shelves?.map(({ _id }) => _id), [shelves])

  if ((shelves?.length ?? 0) <= 0) return null

  return (
    <Box>
      <Typography
        variant="h6"
        component="h1"
        sx={{
          padding: 1,
          paddingTop: 2,
        }}
      >
        <Trans>Continue your shelves</Trans>
      </Typography>
      <HomeShelfList data={shelfIds} />
    </Box>
  )
})
