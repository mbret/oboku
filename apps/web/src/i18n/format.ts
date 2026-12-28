import type { I18n } from "@lingui/core"
import { formatBytes } from "@oboku/shared"

export const getFormattingLocales = (i18n: I18n) => i18n.locales ?? i18n.locale

export const formatDate = (
  value: string | number | Date,
  options: Intl.DateTimeFormatOptions,
  i18n: I18n,
) =>
  new Intl.DateTimeFormat(getFormattingLocales(i18n), options).format(
    new Date(value),
  )

export const formatNumber = (
  value: number,
  options: Intl.NumberFormatOptions,
  i18n: I18n,
) => new Intl.NumberFormat(getFormattingLocales(i18n), options).format(value)

export const formatPercent = (ratio: number, i18n: I18n) =>
  formatNumber(
    ratio,
    {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
    i18n,
  )

export const formatFileSize = (
  bytes: Parameters<typeof formatBytes>[0],
  i18n: I18n,
) => formatBytes(bytes, getFormattingLocales(i18n))
