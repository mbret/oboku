import { Stack, Typography } from "@mui/material"
import { memo } from "react"
import { formatReportDuration, formatRxModelCount } from "./helpers"
import type { SyncReport } from "./useSyncReports"

export const ReportSummary = memo(function ReportSummary({
  entry,
}: {
  entry: SyncReport
}) {
  return (
    <Stack
      sx={{
        gap: 1,
      }}
    >
      <Typography variant="body2">
        <b>Duration:</b> {formatReportDuration(entry.createdAt, entry.endedAt)}
      </Typography>
      <Stack>
        {(["obokucollection", "book", "tag", "link"] as const).map(
          (rxModel) => (
            <Stack key={rxModel}>
              {!!entry[rxModel].added && (
                <Typography variant="body2">
                  {formatRxModelCount(rxModel, entry[rxModel].added)} created
                </Typography>
              )}
              {!!entry[rxModel].deleted && (
                <Typography variant="body2">
                  {formatRxModelCount(rxModel, entry[rxModel].deleted)} deleted
                </Typography>
              )}
              {!!entry[rxModel].updated && (
                <Typography variant="body2">
                  {formatRxModelCount(rxModel, entry[rxModel].updated)} updated
                </Typography>
              )}
              {!!entry[rxModel].fetchedMetadata && (
                <Typography variant="body2">
                  {formatRxModelCount(rxModel, entry[rxModel].fetchedMetadata)}{" "}
                  with metadata fetched
                </Typography>
              )}
            </Stack>
          ),
        )}
      </Stack>
    </Stack>
  )
})
