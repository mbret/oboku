import { Trans, useLingui } from "@lingui/react/macro"
import { ExpandLessRounded, ExpandMoreRounded } from "@mui/icons-material"
import {
  Alert,
  Box,
  Button,
  Chip,
  Stack,
  styled,
  Typography,
} from "@mui/material"
import type { SyncReportEntryDto } from "@oboku/shared"
import { memo, type ReactNode, useState } from "react"
import { EmptyAlert } from "../../common/alerts/EmptyAlert"
import { FetchErrorAlert } from "../../common/alerts/FetchErrorAlert"
import { UnavailableAlert } from "../../common/alerts/UnavailableAlert"
import { VirtuosoList } from "../../common/lists/VirtuosoList"
import { Page } from "../../common/Page"
import { ErrorAlert } from "../../errors/ErrorMessage"
import { shortDateTimeFormat } from "../../common/date/dateTimeFormat"
import { getRxModelIconFromValue } from "./helpers"
import { type SyncReport, useSyncReports } from "./useSyncReports"
import { SkeletonLoader } from "./SkeletonLoader"
import { ReportSummary } from "./ReportSummary"
import { PageContainer } from "../../common/PageContainer"
import { isQueryUnavailable } from "../../queries/isQueryUnavailable"
import { formatDate } from "../../i18n/format"

type ReportItemEvent = {
  hasOccurred: (item: SyncReportEntryDto) => boolean
  renderText: (item: SyncReportEntryDto, label: ReactNode) => ReactNode
}

type ReportRow =
  | {
      type: "report"
      key: string
      entry: SyncReport
      hasEventLines: boolean
      isExpanded: boolean
    }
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

const ReportDetailsToggleButton = styled(Button)({
  alignSelf: "flex-start",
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
      switch (item.rx_model) {
        case "obokucollection":
          return <Trans>Shelf {label} created</Trans>
        case "book":
          return <Trans>Book {label} created</Trans>
        case "tag":
          return <Trans>Tag {label} created</Trans>
        case "link":
          return <Trans>Book file {label} created</Trans>
        case "datasource":
          return <Trans>Library sync {label} created</Trans>
      }
    },
  },
  {
    hasOccurred: function wasTagLinkedToBooks(item) {
      return item.rx_model === "tag" && getLinkedTo(item, "book").length > 0
    },
    renderText: function renderTagLinkedToBooks(item, label) {
      const books = formatLinkedLabels(item, "book")

      return (
        <Trans>
          Tag {label} associated with books {books}
        </Trans>
      )
    },
  },
  {
    hasOccurred: function wasBookLinkedToTags(item) {
      return item.rx_model === "book" && getLinkedTo(item, "tag").length > 0
    },
    renderText: function renderBookLinkedToTags(item, label) {
      const tags = formatLinkedLabels(item, "tag")

      return (
        <Trans>
          Book {label} associated with tags {tags}
        </Trans>
      )
    },
  },
  {
    hasOccurred: function wasBookMetadataFetched(item) {
      return item.rx_model === "book" && !!item.fetchedMetadata
    },
    renderText: function renderBookMetadataFetched(_item, label) {
      return <Trans>Book {label} had metadata refetch</Trans>
    },
  },
  {
    hasOccurred: function isBookOnOtherAccount(item) {
      return item.rx_model === "book" && !!item.hasDifferentProviderCredentials
    },
    renderText: function renderBookOnOtherAccount(_item, label) {
      return (
        <Trans>
          Book {label} has its file on a different connector or account than
          this sync. Metadata refresh skipped.
        </Trans>
      )
    },
  },
  {
    hasOccurred: function wasShelfLinkedToBooks(item) {
      return (
        item.rx_model === "obokucollection" &&
        getLinkedTo(item, "book").length > 0
      )
    },
    renderText: function renderShelfLinkedToBooks(item, label) {
      const books = formatLinkedLabels(item, "book")

      return (
        <Trans>
          Shelf {label} associated with books {books}
        </Trans>
      )
    },
  },
  {
    hasOccurred: function wasBookLinkedToShelves(item) {
      return (
        item.rx_model === "book" &&
        getLinkedTo(item, "obokucollection").length > 0
      )
    },
    renderText: function renderBookLinkedToShelves(item, label) {
      const shelves = formatLinkedLabels(item, "obokucollection")

      return (
        <Trans>
          Book {label} associated with shelves {shelves}
        </Trans>
      )
    },
  },
  {
    hasOccurred: function isShelfOnOtherAccount(item) {
      return (
        item.rx_model === "obokucollection" &&
        !!item.hasDifferentProviderCredentials
      )
    },
    renderText: function renderShelfOnOtherAccount(_item, label) {
      return (
        <Trans>
          Shelf {label} has its folder on a different connector or account than
          this sync. Metadata refresh skipped.
        </Trans>
      )
    },
  },
]

const reportHasEventLines = (entry: SyncReport) =>
  entry.report.report.some((item) =>
    reportItemEvents.some((event) => event.hasOccurred(item)),
  )

const toEventRows = (entry: SyncReport) =>
  entry.report.report.flatMap(function toEventRowsOfItem(item, itemIndex) {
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
  })

const toReportRows = (
  entries: SyncReport[],
  expandedReportIds: ReadonlySet<number>,
) =>
  entries.flatMap(function toRowsOfReport(entry): ReportRow[] {
    const isExpanded = expandedReportIds.has(entry.report.id)
    const reportRow: ReportRow = {
      type: "report",
      key: `${entry.report.id}`,
      entry,
      hasEventLines: reportHasEventLines(entry),
      isExpanded,
    }

    return isExpanded ? [reportRow, ...toEventRows(entry)] : [reportRow]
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
  hasEventLines,
  isExpanded,
  onToggleDetails,
}: {
  entry: SyncReport
  isFirst: boolean
  hasEventLines: boolean
  isExpanded: boolean
  onToggleDetails: () => void
}) {
  const { t, i18n } = useLingui()

  return (
    <Stack sx={{ pt: isFirst ? 0 : 2, pb: isExpanded ? 1 : 0 }}>
      <ReportTitleStack direction="row">
        <Chip
          size="small"
          label={t({ message: "sync", context: "kind of report" })}
          variant="filled"
        />
        <ReportDateTypography variant="body1" component="h2">
          {formatDate(entry.createdAt, shortDateTimeFormat, i18n)}
        </ReportDateTypography>
        <Box>
          {entry.report.state === "error" && (
            <Chip
              size="small"
              label={t({ message: "error", context: "state of a sync" })}
              color="error"
              variant="outlined"
            />
          )}
          {entry.report.state === "success" && (
            <Chip
              size="small"
              label={t({ message: "success", context: "state of a sync" })}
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
            <Trans>
              Some books or shelves were synced but could not have their
              metadata refreshed because their files use a different connector
              or account than this sync.
            </Trans>
          </Alert>
        )}
        <ReportSummary entry={entry} />
        {hasEventLines && (
          <ReportDetailsToggleButton
            size="small"
            aria-expanded={isExpanded}
            endIcon={isExpanded ? <ExpandLessRounded /> : <ExpandMoreRounded />}
            onClick={onToggleDetails}
          >
            {isExpanded ? t`Hide details` : t`Show details`}
          </ReportDetailsToggleButton>
        )}
      </ReportDetailsStack>
    </Stack>
  )
}

export const LibrarySyncsReportsScreen = memo(
  function LibrarySyncsReportsScreen() {
    const reportsQuery = useSyncReports()
    const { data, isPending, isError } = reportsQuery
    const isUnavailable = isQueryUnavailable(reportsQuery)
    const isWaitingForReports = isPending && !isUnavailable
    const hasNoReport = data?.length === 0 && !isError
    const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null)
    const [expandedReportIds, setExpandedReportIds] = useState<
      ReadonlySet<number>
    >(() => new Set())
    const rows = toReportRows(data ?? [], expandedReportIds)
    const rowKeys = rows.map((row) => row.key)
    const hasReports = rows.length > 0

    function toggleReportDetails(reportId: number) {
      setExpandedReportIds(function toggleReportId(reportIds) {
        const nextReportIds = new Set(reportIds)

        if (nextReportIds.has(reportId)) {
          nextReportIds.delete(reportId)
        } else {
          nextReportIds.add(reportId)
        }

        return nextReportIds
      })
    }

    return (
      <Page ref={setScrollerEl} bottomGutter={false}>
        <PageContainer>
          <Stack sx={{ py: 2, gap: 2 }}>
            {isWaitingForReports && <SkeletonLoader />}
            {isError && (
              <FetchErrorAlert>
                <Trans>
                  Something went wrong while loading your reports. Please try
                  again later.
                </Trans>
              </FetchErrorAlert>
            )}
            {isUnavailable && (
              <UnavailableAlert>
                <Trans>Your reports can't be loaded right now.</Trans>
              </UnavailableAlert>
            )}
            {hasNoReport && (
              <EmptyAlert>
                <Trans>
                  You don't have any reports yet. They will appear after you
                  start a sync.
                </Trans>
              </EmptyAlert>
            )}
            {hasReports && (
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
                      hasEventLines={row.hasEventLines}
                      isExpanded={row.isExpanded}
                      onToggleDetails={function toggleDetailsOfRow() {
                        toggleReportDetails(row.entry.report.id)
                      }}
                    />
                  ) : (
                    <ReportItemEventRow item={row.item} event={row.event} />
                  )
                }}
              />
            )}
          </Stack>
        </PageContainer>
      </Page>
    )
  },
)
