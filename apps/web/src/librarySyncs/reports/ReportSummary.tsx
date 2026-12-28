import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Stack, Typography } from "@mui/material"
import { memo, type ReactNode } from "react"
import { formatReportDuration } from "./helpers"
import type { SyncReport } from "./useSyncReports"

function ReportCountTypography({
  count,
  children,
}: {
  count: number
  children: ReactNode
}) {
  if (!count) return null

  return <Typography variant="body2">{children}</Typography>
}

export const ReportSummary = memo(function ReportSummary({
  entry,
}: {
  entry: SyncReport
}) {
  const {
    obokucollection: shelves,
    book: books,
    tag: tags,
    link: bookFiles,
  } = entry
  const { i18n } = useLingui()
  const duration = formatReportDuration(entry.createdAt, entry.endedAt, i18n)

  return (
    <Stack
      sx={{
        gap: 1,
      }}
    >
      <Typography variant="body2">
        <Trans>
          <b>Duration:</b> {duration}
        </Trans>
      </Typography>
      <Stack>
        <ReportCountTypography count={shelves.added}>
          <Plural
            value={shelves.added}
            one="# shelf created"
            other="# shelves created"
          />
        </ReportCountTypography>
        <ReportCountTypography count={shelves.deleted}>
          <Plural
            value={shelves.deleted}
            one="# shelf deleted"
            other="# shelves deleted"
          />
        </ReportCountTypography>
        <ReportCountTypography count={shelves.updated}>
          <Plural
            value={shelves.updated}
            one="# shelf updated"
            other="# shelves updated"
          />
        </ReportCountTypography>
        <ReportCountTypography count={shelves.fetchedMetadata}>
          <Plural
            value={shelves.fetchedMetadata}
            one="# shelf with metadata fetched"
            other="# shelves with metadata fetched"
          />
        </ReportCountTypography>
        <ReportCountTypography count={books.added}>
          <Plural
            value={books.added}
            one="# book created"
            other="# books created"
          />
        </ReportCountTypography>
        <ReportCountTypography count={books.deleted}>
          <Plural
            value={books.deleted}
            one="# book deleted"
            other="# books deleted"
          />
        </ReportCountTypography>
        <ReportCountTypography count={books.updated}>
          <Plural
            value={books.updated}
            one="# book updated"
            other="# books updated"
          />
        </ReportCountTypography>
        <ReportCountTypography count={books.fetchedMetadata}>
          <Plural
            value={books.fetchedMetadata}
            one="# book with metadata fetched"
            other="# books with metadata fetched"
          />
        </ReportCountTypography>
        <ReportCountTypography count={tags.added}>
          <Plural
            value={tags.added}
            one="# tag created"
            other="# tags created"
          />
        </ReportCountTypography>
        <ReportCountTypography count={tags.deleted}>
          <Plural
            value={tags.deleted}
            one="# tag deleted"
            other="# tags deleted"
          />
        </ReportCountTypography>
        <ReportCountTypography count={tags.updated}>
          <Plural
            value={tags.updated}
            one="# tag updated"
            other="# tags updated"
          />
        </ReportCountTypography>
        <ReportCountTypography count={tags.fetchedMetadata}>
          <Plural
            value={tags.fetchedMetadata}
            one="# tag with metadata fetched"
            other="# tags with metadata fetched"
          />
        </ReportCountTypography>
        <ReportCountTypography count={bookFiles.added}>
          <Plural
            value={bookFiles.added}
            one="# book file created"
            other="# book files created"
          />
        </ReportCountTypography>
        <ReportCountTypography count={bookFiles.deleted}>
          <Plural
            value={bookFiles.deleted}
            one="# book file deleted"
            other="# book files deleted"
          />
        </ReportCountTypography>
        <ReportCountTypography count={bookFiles.updated}>
          <Plural
            value={bookFiles.updated}
            one="# book file updated"
            other="# book files updated"
          />
        </ReportCountTypography>
        <ReportCountTypography count={bookFiles.fetchedMetadata}>
          <Plural
            value={bookFiles.fetchedMetadata}
            one="# book file with metadata fetched"
            other="# book files with metadata fetched"
          />
        </ReportCountTypography>
      </Stack>
    </Stack>
  )
})
