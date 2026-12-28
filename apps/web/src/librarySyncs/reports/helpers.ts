import {
  CloudRounded,
  FolderRounded,
  LocalOfferRounded,
  MenuBookRounded,
} from "@mui/icons-material"
import type { I18n } from "@lingui/core"
import type { SyncReportEntryDto } from "@oboku/shared"
import { createDurationFromSeconds } from "../../common/date/duration"
import { formatNumber, getFormattingLocales } from "../../i18n/format"

const zeroSecondsFormat: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "second",
  unitDisplay: "short",
}

type ReportRxModel = SyncReportEntryDto["rx_model"]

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

export const formatReportDuration = (start: Date, end: Date, i18n: I18n) => {
  const totalSeconds = Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / 1000),
  )

  if (totalSeconds === 0) {
    return formatNumber(0, zeroSecondsFormat, i18n)
  }

  const durationFormatter = new Intl.DurationFormat(
    getFormattingLocales(i18n),
    { style: "short" },
  )

  return durationFormatter.format(createDurationFromSeconds(totalSeconds))
}
