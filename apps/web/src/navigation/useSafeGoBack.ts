import {
  type HistoryWriter,
  queueHistoryChange,
} from "@oboku/react-router-navigation"
import { ROUTES } from "./routes"

/**
 * Goes back one entry if the app has one. Otherwise it opens `defaultTo` in
 * place of the shown entry, or leaves the app from the home screen. Call it
 * inside a history change.
 */
export function goBackOrOpen(
  writer: HistoryWriter,
  defaultTo: string = ROUTES.HOME,
) {
  const isHomeScreen = writer.shownUrl.pathname === ROUTES.HOME

  if (writer.canGoBack() || isHomeScreen) return writer.go(-1)

  return writer.replace(defaultTo)
}

/**
 * `goBack` goes back one entry if the app has one. Otherwise it opens
 * `defaultTo`, or the home screen, in place of the shown entry, or leaves the
 * app from the home screen. It runs after the history changes queued before
 * it.
 */
export function useSafeGoBack() {
  function goBack(defaultTo?: string) {
    queueHistoryChange(function goBackOrOpenDefault(writer) {
      return goBackOrOpen(writer, defaultTo)
    })
  }

  return { goBack }
}
