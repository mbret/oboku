import { signal, useSignalValue } from "reactjrx"
import { STORAGE_PREFIX_KEY } from "../storage/constants"
import { activateLocale } from "./activateLocale"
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

export function activateLanguageSetting() {
  return activateLocale(toLocale(languageSettingSignal.getValue()))
}

export async function changeLanguageSetting(languageSetting: LanguageSetting) {
  if (languageSetting === defaultLanguageSetting) {
    localStorage.removeItem(LANGUAGE_SETTING_STORAGE_KEY)
  } else {
    localStorage.setItem(LANGUAGE_SETTING_STORAGE_KEY, languageSetting)
  }

  languageSettingSignal.update(languageSetting)

  await activateLocale(toLocale(languageSetting))
}
