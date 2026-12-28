import type { I18n } from "@lingui/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { Chip, Divider, Stack, Typography, styled } from "@mui/material"
import { useBookOptimize } from "../BookOptimizeProvider"
import { Report, ReportRow } from "../Report"
import { formatFileSize, formatNumber } from "../../../i18n/format"

const FileFormatsSectionStack = styled(Stack)(({ theme }) => ({
  gap: theme.spacing(0.75),
}))

const FileFormatChipsStack = styled(Stack)(({ theme }) => ({
  flexDirection: "row",
  flexWrap: "wrap",
  gap: theme.spacing(0.5),
}))

const formatResolution = (
  { width, height }: { width: number; height: number },
  i18n: I18n,
) => {
  const aspectRatio = formatNumber(
    width / height,
    { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    i18n,
  )

  return `${width} × ${height} px (${aspectRatio}:1)`
}

export function ContentReport() {
  const { t, i18n } = useLingui()
  const { inspection } = useBookOptimize()
  const {
    fileSize,
    fileCount,
    fileExtensions,
    imageCount,
    imageBytes,
    averageImageResolution,
  } = inspection
  const averageImageBytes = imageCount > 0 ? imageBytes / imageCount : undefined

  return (
    <Report title={t`Content report`}>
      <ReportRow
        label={t`File size`}
        value={formatFileSize(fileSize, i18n) ?? "—"}
      />
      <ReportRow label={t`Files`} value={formatNumber(fileCount, {}, i18n)} />
      <ReportRow label={t`Images`} value={formatNumber(imageCount, {}, i18n)} />
      {imageBytes > 0 && (
        <ReportRow
          label={t`Images total size`}
          value={formatFileSize(imageBytes, i18n) ?? "—"}
        />
      )}
      <ReportRow
        label={t`Average image size`}
        value={formatFileSize(averageImageBytes, i18n) ?? "—"}
      />
      {averageImageResolution && (
        <ReportRow
          label={t`Average resolution`}
          value={formatResolution(averageImageResolution, i18n)}
        />
      )}
      <Divider />
      <FileFormatsSectionStack>
        <Typography variant="body2" color="text.secondary">
          <Trans>File formats</Trans>
        </Typography>
        <FileFormatChipsStack>
          {fileExtensions.length > 0 ? (
            fileExtensions.map(function renderFileExtension(extension) {
              return (
                <Chip
                  key={extension}
                  label={extension}
                  size="small"
                  variant="outlined"
                />
              )
            })
          ) : (
            <Typography variant="body2">—</Typography>
          )}
        </FileFormatChipsStack>
      </FileFormatsSectionStack>
    </Report>
  )
}
