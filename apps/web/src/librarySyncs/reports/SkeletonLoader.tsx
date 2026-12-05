import { Stack, Skeleton } from "@mui/material"
import { memo } from "react"

export const SkeletonLoader = memo(function SkeletonLoader() {
  return (
    <Stack
      role="status"
      aria-label="Loading reports"
      sx={{
        gap: 2,
        maxWidth: 600,
      }}
    >
      <Skeleton variant="text" width="60%" />
      <Stack>
        <Skeleton variant="text" width="70%" />
        <Skeleton variant="text" width="80%" />
        <Skeleton variant="text" width="50%" />
      </Stack>
    </Stack>
  )
})
