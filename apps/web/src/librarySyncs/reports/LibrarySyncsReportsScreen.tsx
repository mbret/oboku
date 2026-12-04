import { Alert, Box, Chip, Stack, styled, Typography } from "@mui/material"
import type { SyncReportEntryDto } from "@oboku/shared"
import { memo, type ReactNode, useState } from "react"
import { EmptyAlert } from "../../common/alerts/EmptyAlert"
import { VirtuosoList } from "../../common/lists/VirtuosoList"
import { Page } from "../../common/Page"
import { ErrorAlert } from "../../errors/ErrorMessage"
import {
  formatReportDateTime,
  getRxModelLabelFromValue,
  getRxModelIconFromValue,
} from "./helpers"
import { type SyncReport, useSyncReports } from "./useSyncReports"
import { SkeletonLoader } from "./SkeletonLoader"
import { ReportSummary } from "./ReportSummary"
import { PageContainer } from "../../common/PageContainer"

type ReportItemEvent = {
  hasOccurred: (item: SyncReportEntryDto) => boolean
  renderText: (item: SyncReportEntryDto, label: ReactNode) => ReactNode
}

type ReportRow =
  | { type: "report"; key: string; entry: SyncReport }
  | {
      type: "event"
      key: string
      item: SyncReportEntryDto
      event: ReportItemEvent
    }

const ReportTitleStack = styled(Stack)(function styleReportTitleStack({
  theme,
}) {
  return { gap: theme.spacing(1) }
})

// `styled` drops Typography's polymorphic `component` prop from its type.
const ReportDateTypography = styled(Typography)({
  fontWeight: "bold",
}) as typeof Typography

const ReportDetailsStack = styled(Stack)(function styleReportDetailsStack({
  theme,
}) {
  return {
    marginTop: theme.spacing(1),
    gap: theme.spacing(1),
    paddingLeft: theme.spacing(1),
  }
})

const ReportListBox = styled(Box)(function styleReportListBox({ theme }) {
  return { padding: theme.spacing(2) }
})

const ReportEventBox = styled(Box)(function styleReportEventBox({ theme }) {
  return { paddingLeft: theme.spacing(1) }
})

const listStyle = { width: "100%" }

const getLinkedTo = (
  item: SyncReportEntryDto,
  rxModel: SyncReportEntryDto["rx_model"],
) => (item.linkedTo ?? []).filter((linked) => linked.rx_model === rxModel)

const formatLinkedLabels = (
  item: SyncReportEntryDto,
  rxModel: SyncReportEntryDto["rx_model"],
) =>
  getLinkedTo(item, rxModel)
    .map(({ id, label }) => `"${label ?? id}"`)
    .join(`, `)

const reportItemEvents: ReportItemEvent[] = [
  {
    hasOccurred: function wasCreated(item) {
      return !!item.added
    },
    renderText: function renderCreated(item, label) {
      return (
        <>
          {getRxModelLabelFromValue(item.rx_model)} {label} created
        </>
      )
    },
  },
  {
    hasOccurred: function wasTagLinkedToBooks(item) {
      return item.rx_model === "tag" && getLinkedTo(item, "book").length > 0
    },
    renderText: function renderTagLinkedToBooks(item, label) {
      return (
        <>
          Tag {label} associated with books {formatLinkedLabels(item, "book")}
        </>
      )
    },
  },
  {
    hasOccurred: function wasBookLinkedToTags(item) {
      return item.rx_model === "book" && getLinkedTo(item, "tag").length > 0
    },
    renderText: function renderBookLinkedToTags(item, label) {
      return (
        <>
          Book {label} associated with tags {formatLinkedLabels(item, "tag")}
        </>
      )
    },
  },
  {
    hasOccurred: function wasBookMetadataFetched(item) {
      return item.rx_model === "book" && !!item.fetchedMetadata
    },
    renderText: function renderBookMetadataFetched(_item, label) {
      return <>Book {label} had metadata refetch</>
    },
  },
  {
    hasOccurred: function isBookOnOtherAccount(item) {
      return item.rx_model === "book" && !!item.hasDifferentProviderCredentials
    },
    renderText: function renderBookOnOtherAccount(_item, label) {
      return (
        <>
          Book {label} has its file on a different connector or account than
          this sync. Metadata refresh skipped.
        </>
      )
    },
  },
  {
    hasOccurred: function wasCollectionLinkedToBooks(item) {
      return (
        item.rx_model === "obokucollection" &&
        getLinkedTo(item, "book").length > 0
      )
    },
    renderText: function renderCollectionLinkedToBooks(item, label) {
      return (
        <>
          Collection {label} associated with books{" "}
          {formatLinkedLabels(item, "book")}
        </>
      )
    },
  },
  {
    hasOccurred: function wasBookLinkedToCollections(item) {
      return (
        item.rx_model === "book" &&
        getLinkedTo(item, "obokucollection").length > 0
      )
    },
    renderText: function renderBookLinkedToCollections(item, label) {
      return (
        <>
          Book {label} associated with collections{" "}
          {formatLinkedLabels(item, "obokucollection")}
        </>
      )
    },
  },
  {
    hasOccurred: function isCollectionOnOtherAccount(item) {
      return (
        item.rx_model === "obokucollection" &&
        !!item.hasDifferentProviderCredentials
      )
    },
    renderText: function renderCollectionOnOtherAccount(_item, label) {
      return (
        <>
          Collection {label} has its folder on a different connector or account
          than this sync. Metadata refresh skipped.
        </>
      )
    },
  },
]

const toReportRows = (entries: SyncReport[]) =>
  entries.flatMap(function toRowsOfReport(entry): ReportRow[] {
    const eventRows = entry.report.report.flatMap(
      function toEventRowsOfItem(item, itemIndex) {
        return reportItemEvents
          .filter((event) => event.hasOccurred(item))
          .map(function toEventRow(event, eventIndex): ReportRow {
            return {
              type: "event",
              key: `${entry.report.id}-${itemIndex}-${eventIndex}`,
              item,
              event,
            }
          })
      },
    )

    return [{ type: "report", key: `${entry.report.id}`, entry }, ...eventRows]
  })

function ReportItemEventRow({
  item,
  event,
}: {
  item: SyncReportEntryDto
  event: ReportItemEvent
}) {
  const ModelIcon = getRxModelIconFromValue(item.rx_model)

  return (
    <ReportEventBox>
      <ModelIcon
        fontSize="small"
        style={{ verticalAlign: "middle" }}
        color="action"
      />{" "}
      <Typography variant="caption" component="span">
        {event.renderText(item, <b>{item.label ?? item.id}</b>)}
      </Typography>
    </ReportEventBox>
  )
}

function ReportHeaderRow({
  entry,
  isFirst,
}: {
  entry: SyncReport
  isFirst: boolean
}) {
  return (
    <Stack sx={{ pt: isFirst ? 0 : 2, pb: 1 }}>
      <ReportTitleStack direction="row">
        <Chip size="small" label="sync" variant="filled" />
        <ReportDateTypography variant="body1" component="h2">
          {formatReportDateTime(entry.createdAt)}
        </ReportDateTypography>
        <Box>
          {entry.report.state === "error" && (
            <Chip size="small" label="error" color="error" variant="outlined" />
          )}
          {entry.report.state === "success" && (
            <Chip
              size="small"
              label="success"
              color="success"
              variant="outlined"
            />
          )}
        </Box>
      </ReportTitleStack>
      <ReportDetailsStack>
        {entry.report.error_code && (
          <ErrorAlert error={entry.report.error_code} />
        )}
        {entry.report.has_different_provider_credentials && (
          <Alert severity="info">
            Some books or collections were synced but could not have their
            metadata refreshed because their files use a different connector or
            account than this sync.
          </Alert>
        )}
        <ReportSummary entry={entry} />
      </ReportDetailsStack>
    </Stack>
  )
}

export const LibrarySyncsReportsScreen = memo(
  function LibrarySyncsReportsScreen() {
    const { data, isLoading } = useSyncReports()
    const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null)
    const rows = toReportRows(data ?? [])
    const rowKeys = rows.map((row) => row.key)

    return (
      <Page ref={setScrollerEl} bottomGutter={false}>
        <PageContainer disableGutters>
          {isLoading ? (
            <SkeletonLoader />
          ) : !data?.length ? (
            <EmptyAlert sx={{ m: 2 }}>
              You don't have any reports yet. They will appears after you start
              a sync.
            </EmptyAlert>
          ) : (
            <ReportListBox>
              <VirtuosoList
                data={rowKeys}
                style={listStyle}
                customScrollParent={scrollerEl ?? undefined}
                rowRenderer={function renderReportRow(rowIndex) {
                  const row = rows[rowIndex]

                  if (!row) return null

                  return row.type === "report" ? (
                    <ReportHeaderRow
                      entry={row.entry}
                      isFirst={rowIndex === 0}
                    />
                  ) : (
                    <ReportItemEventRow item={row.item} event={row.event} />
                  )
                }}
              />
            </ReportListBox>
          )}
        </PageContainer>
      </Page>
    )
  },
)
