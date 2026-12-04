import { Alert, Box, Chip, Stack, styled, Typography } from "@mui/material"
import { memo, useState } from "react"
import { EmptyAlert } from "../../common/alerts/EmptyAlert"
import { VirtuosoList } from "../../common/lists/VirtuosoList"
import { ErrorAlert } from "../../errors/ErrorMessage"
import {
  formatReportDateTime,
  getRxModelLabelFromValue,
  getRxModelIconFromValue,
} from "./helpers"
import { useSyncReports } from "./useSyncReports"
import { SkeletonLoader } from "./SkeletonLoader"
import { ReportSummary } from "./ReportSummary"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"

type SyncReportEntry = NonNullable<
  ReturnType<typeof useSyncReports>["data"]
>[number]

type SyncReportItem = SyncReportEntry["report"]["report"][number]

type SyncReportItemEvent =
  | "created"
  | "tagLinkedToBooks"
  | "bookLinkedToTags"
  | "bookMetadataFetched"
  | "bookOnOtherAccount"
  | "collectionLinkedToBooks"
  | "bookLinkedToCollections"
  | "collectionOnOtherAccount"

type ReportRow =
  | { type: "report"; key: string; entry: SyncReportEntry }
  | {
      type: "event"
      key: string
      item: SyncReportItem
      event: SyncReportItemEvent
    }

const ScrollerStack = styled(Stack)({
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
})

const ReportEventBox = styled(Box)(function styleReportEventBox({ theme }) {
  return { paddingLeft: theme.spacing(1) }
})

const listStyle = { width: "100%" }

const isLinkedTo = (
  item: SyncReportItem,
  rxModel: SyncReportItem["rx_model"],
) => item.linkedTo?.some((linked) => linked.rx_model === rxModel) ?? false

const listItemEvents = (item: SyncReportItem): SyncReportItemEvent[] => {
  const isBook = item.rx_model === "book"
  const isTag = item.rx_model === "tag"
  const isCollection = item.rx_model === "obokucollection"
  const eventOccurrences: [SyncReportItemEvent, boolean][] = [
    ["created", !!item.added],
    ["tagLinkedToBooks", isTag && isLinkedTo(item, "book")],
    ["bookLinkedToTags", isBook && isLinkedTo(item, "tag")],
    ["bookMetadataFetched", isBook && !!item.fetchedMetadata],
    ["bookOnOtherAccount", isBook && !!item.hasDifferentProviderCredentials],
    ["collectionLinkedToBooks", isCollection && isLinkedTo(item, "book")],
    ["bookLinkedToCollections", isBook && isLinkedTo(item, "obokucollection")],
    [
      "collectionOnOtherAccount",
      isCollection && !!item.hasDifferentProviderCredentials,
    ],
  ]

  return eventOccurrences
    .filter(([, hasOccurred]) => hasOccurred)
    .map(([event]) => event)
}

const toReportRows = (entries: SyncReportEntry[]) =>
  entries.flatMap((entry): ReportRow[] => [
    { type: "report", key: `${entry.report.id}`, entry },
    ...entry.report.report.flatMap((item, itemIndex) =>
      listItemEvents(item).map(
        (event): ReportRow => ({
          type: "event",
          key: `${entry.report.id}-${itemIndex}-${event}`,
          item,
          event,
        }),
      ),
    ),
  ])

const formatLinkedLabels = (
  item: SyncReportItem,
  rxModel: SyncReportItem["rx_model"],
) =>
  (item.linkedTo ?? [])
    .filter((linked) => linked.rx_model === rxModel)
    .map(({ id, label }) => `"${label ?? id}"`)
    .join(`, `)

function ReportItemEventText({
  item,
  event,
}: {
  item: SyncReportItem
  event: SyncReportItemEvent
}) {
  const label = <b>{item.label ?? item.id}</b>

  switch (event) {
    case "created":
      return (
        <>
          {getRxModelLabelFromValue(item.rx_model)} {label} created
        </>
      )
    case "tagLinkedToBooks":
      return (
        <>
          Tag {label} associated with books {formatLinkedLabels(item, "book")}
        </>
      )
    case "bookLinkedToTags":
      return (
        <>
          Book {label} associated with tags {formatLinkedLabels(item, "tag")}
        </>
      )
    case "bookMetadataFetched":
      return <>Book {label} had metadata refetch</>
    case "bookOnOtherAccount":
      return (
        <>
          Book {label} has its file on a different connector or account than
          this sync. Metadata refresh skipped.
        </>
      )
    case "collectionLinkedToBooks":
      return (
        <>
          Collection {label} associated with books{" "}
          {formatLinkedLabels(item, "book")}
        </>
      )
    case "bookLinkedToCollections":
      return (
        <>
          Book {label} associated with collections{" "}
          {formatLinkedLabels(item, "obokucollection")}
        </>
      )
    case "collectionOnOtherAccount":
      return (
        <>
          Collection {label} has its folder on a different connector or account
          than this sync. Metadata refresh skipped.
        </>
      )
  }
}

function ReportItemEventRow({
  item,
  event,
}: {
  item: SyncReportItem
  event: SyncReportItemEvent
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
        <ReportItemEventText item={item} event={event} />
      </Typography>
    </ReportEventBox>
  )
}

function ReportHeaderRow({
  entry,
  isFirst,
}: {
  entry: SyncReportEntry
  isFirst: boolean
}) {
  return (
    <Stack sx={{ pt: isFirst ? 0 : 2, pb: 1 }}>
      <Stack
        direction="row"
        sx={{
          gap: 1,
          justifyItems: "center",
        }}
      >
        <Chip size="small" label="sync" variant="filled" />
        <Typography
          variant="body1"
          component="h2"
          sx={{
            fontWeight: "bold",
          }}
        >
          {formatReportDateTime(entry.createdAt)}
        </Typography>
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
      </Stack>
      <Stack
        sx={{
          mt: 1,
          gap: 1,
          pl: 1,
        }}
      >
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
      </Stack>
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
      <ScrollerStack ref={setScrollerEl}>
        <PageContainer disableGutters>
          {isLoading ? (
            <SkeletonLoader />
          ) : !data?.length ? (
            <EmptyAlert sx={{ m: 2 }}>
              You don't have any reports yet. They will appears after you start
              a sync.
            </EmptyAlert>
          ) : (
            <PageSection variant="stack">
              <VirtuosoList
                data={rowKeys}
                style={listStyle}
                customScrollParent={scrollerEl ?? undefined}
                rowRenderer={function renderReportRow(rowIndex) {
                  const row = rows[rowIndex]

                  if (row?.type === "report") {
                    return (
                      <ReportHeaderRow
                        entry={row.entry}
                        isFirst={rowIndex === 0}
                      />
                    )
                  }

                  if (row?.type === "event") {
                    return (
                      <ReportItemEventRow item={row.item} event={row.event} />
                    )
                  }

                  return null
                }}
              />
            </PageSection>
          )}
        </PageContainer>
      </ScrollerStack>
    )
  },
)
