import { useLingui } from "@lingui/react/macro"
import { Box, LinearProgress, Typography } from "@mui/material"
import { formatBytes } from "@oboku/shared"

export const usagePercentFormat: Intl.NumberFormatOptions = {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}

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
  const locales = i18n.locales ?? i18n.locale
  const usedRatio = usedBytes / (totalBytes || 1)
  const usedSize = formatBytes(usedBytes, locales)
  const totalSize = formatBytes(totalBytes, locales)
  const usedPercent = i18n.number(usedRatio, usagePercentFormat)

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
