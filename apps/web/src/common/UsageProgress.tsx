import { useLingui } from "@lingui/react/macro"
import { Box, LinearProgress, Typography } from "@mui/material"
import { formatFileSize, formatPercent } from "../i18n/format"

/**
 * A bar and an "X used of Y (Z%)" line. The bar stops at 100% when
 * `usedBytes` passes `totalBytes`; the line keeps the real percentage.
 */
export function UsageProgress({
  usedBytes,
  totalBytes,
}: {
  usedBytes: number
  totalBytes: number
}) {
  const { t, i18n } = useLingui()
  const usedRatio = usedBytes / (totalBytes || 1)
  const usedSize = formatFileSize(usedBytes, i18n)
  const totalSize = formatFileSize(totalBytes, i18n)
  const usedPercent = formatPercent(usedRatio, i18n)

  return (
    <div>
      <Box sx={{ marginY: 1 }}>
        <LinearProgress
          variant="determinate"
          value={Math.min(usedRatio * 100, 100)}
        />
      </Box>
      <Typography gutterBottom variant="body2">
        {t`${usedSize} used of ${totalSize} (${usedPercent})`}
      </Typography>
    </div>
  )
}
