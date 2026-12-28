import type { I18n } from "@lingui/core"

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
