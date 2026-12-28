import { i18n, type Messages } from "@lingui/core"
import { pickFormattingLocales, type SupportedLocale } from "./supportedLocales"

const catalogLoaders = {
  en: function loadEnglishCatalog() {
    return import("./locales/en.po")
  },
  fr: function loadFrenchCatalog() {
    return import("./locales/fr.po")
  },
} satisfies Record<SupportedLocale, () => Promise<{ messages: Messages }>>

export async function loadLocaleCatalog(locale: SupportedLocale) {
  const { messages } = await catalogLoaders[locale]()

  return messages
}

export function activateLocaleCatalog(
  locale: SupportedLocale,
  messages: Messages,
) {
  i18n.loadAndActivate({
    locale,
    locales: pickFormattingLocales(locale, navigator.languages),
    messages,
  })
  document.documentElement.lang = locale
}

export async function activateLocale(locale: SupportedLocale) {
  activateLocaleCatalog(locale, await loadLocaleCatalog(locale))
}
