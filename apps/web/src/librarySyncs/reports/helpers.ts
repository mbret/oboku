import {
  CloudRounded,
  FolderRounded,
  LocalOfferRounded,
  MenuBookRounded,
} from "@mui/icons-material"
import type { SyncReportEntryDto } from "@oboku/shared"
import { createDurationFromSeconds } from "../../common/date/duration"

const reportDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "short",
  timeStyle: "short",
})

const reportDurationFormatter = new Intl.DurationFormat(undefined, {
  style: "short",
})

const reportZeroSecondsFormatter = new Intl.NumberFormat(undefined, {
  style: "unit",
  unit: "second",
  unitDisplay: "short",
})

type ReportRxModel = SyncReportEntryDto["rx_model"]

const rxModelNouns: Record<ReportRxModel, { one: string; other: string }> = {
  obokucollection: { one: "shelf", other: "shelves" },
  book: { one: "book", other: "books" },
  tag: { one: "tag", other: "tags" },
  link: { one: "book file", other: "book files" },
  datasource: { one: "library sync", other: "library syncs" },
}

export const getRxModelLabelFromValue = (rxModel: ReportRxModel) =>
  rxModelNouns[rxModel].one

/** "1 shelf", "3 shelves". */
export const formatRxModelCount = (rxModel: ReportRxModel, count: number) => {
  const nouns = rxModelNouns[rxModel]

  return `${count} ${count === 1 ? nouns.one : nouns.other}`
}

export const getRxModelIconFromValue = (rxModel: ReportRxModel) => {
  switch (rxModel) {
    case "obokucollection":
      return FolderRounded
    case "tag":
      return LocalOfferRounded
    case "datasource":
      return CloudRounded
    case "link":
      return LocalOfferRounded
    default:
      return MenuBookRounded
  }
}

export const formatReportDateTime = (date: Date) =>
  reportDateTimeFormatter.format(date)

export const formatReportDuration = (start: Date, end: Date) => {
  const totalSeconds = Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / 1000),
  )

  if (totalSeconds === 0) {
    return reportZeroSecondsFormatter.format(0)
  }

  return reportDurationFormatter.format(createDurationFromSeconds(totalSeconds))
}
