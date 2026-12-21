import { signal, useSignalValue } from "reactjrx"
import { distinctUntilChanged, from, map, switchMap } from "rxjs"
import { STORAGE_PREFIX_KEY } from "../storage/constants"
import { activateLocaleCatalog, loadLocaleCatalog } from "./activateLocale"
import {
  isSupportedLocale,
  pickSupportedLocale,
  type SupportedLocale,
} from "./supportedLocales"

const LANGUAGE_SETTING_STORAGE_KEY = `${STORAGE_PREFIX_KEY}:language`

export const defaultLanguageSetting = "default"

/**
 * The language the user chose on this device, or `default` to follow the
 * browser's languages.
 */
export type LanguageSetting = typeof defaultLanguageSetting | SupportedLocale

/** The locale that `default` resolves to, read once when the app starts. */
export const browserLocale = pickSupportedLocale(navigator.languages)

function readStoredLanguageSetting(): LanguageSetting {
  const storedLanguageSetting = localStorage.getItem(
    LANGUAGE_SETTING_STORAGE_KEY,
  )
  const isStoredLocaleSupported =
    storedLanguageSetting !== null && isSupportedLocale(storedLanguageSetting)

  return isStoredLocaleSupported
    ? storedLanguageSetting
    : defaultLanguageSetting
}

const languageSettingSignal = signal<LanguageSetting>({
  default: readStoredLanguageSetting(),
})

export function useLanguageSetting() {
  return useSignalValue(languageSettingSignal)
}

function toLocale(languageSetting: LanguageSetting): SupportedLocale {
  return languageSetting === defaultLanguageSetting
    ? browserLocale
    : languageSetting
}

/**
 * Activates the locale of the language setting, then again each time the
 * setting changes. A catalog that loads after a newer change is dropped.
 * Resolves once the first locale is active.
 */
export function followLanguageSetting() {
  const { promise: firstLocaleActivated, resolve } =
    Promise.withResolvers<void>()

  languageSettingSignal
    .pipe(
      map(toLocale),
      distinctUntilChanged(),
      switchMap(function loadCatalogOfLatestLocale(locale) {
        return from(loadLocaleCatalog(locale)).pipe(
          map((messages) => ({ locale, messages })),
        )
      }),
    )
    .subscribe(function activateLoadedCatalog({ locale, messages }) {
      activateLocaleCatalog(locale, messages)
      resolve()
    })

  return firstLocaleActivated
}

export function changeLanguageSetting(languageSetting: LanguageSetting) {
  if (languageSetting === defaultLanguageSetting) {
    localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)
  } else {
    localStorage.setItem(LANGUAGE_SETTING_STORAGE_KEY, languageSetting)
  }

  languageSettingSignal.update(languageSetting)
}
