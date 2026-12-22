import {
  CloudRounded,
  FolderRounded,
  LocalOfferRounded,
  MenuBookRounded,
} from "@mui/icons-material"
import type { I18n } from "@lingui/core"
import type { SyncReportEntryDto } from "@oboku/shared"
import { createDurationFromSeconds } from "../../common/date/duration"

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
    return i18n.number(0, zeroSecondsFormat)
  }

  const durationFormatter = new Intl.DurationFormat(
    i18n.locales ?? i18n.locale,
    { style: "short" },
  )

  return durationFormatter.format(createDurationFromSeconds(totalSeconds))
}
