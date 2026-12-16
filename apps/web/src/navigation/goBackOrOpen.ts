import {
  type HistoryWriter,
  queueHistoryChange,
} from "@oboku/react-router-navigation"
import { ROUTES } from "./routes"

/**
 * Goes back one entry if the app has one. Otherwise it opens `fallback` in
 * place of the shown entry, or leaves the app from the home screen. Call it
 * inside a history change.
 */
export function goBackOrOpen(
  writer: HistoryWriter,
  fallback: string = ROUTES.HOME,
) {
  const isHomeScreen = writer.shownUrl.pathname === ROUTES.HOME

  if (writer.canGoBack() || isHomeScreen) return writer.go(-1)

  return writer.replace(fallback)
}

/**
 * `goBackOrOpen` goes back one entry if the app has one. Otherwise it opens
 * `fallback`, or the home screen, in place of the shown entry, or leaves the
 * app from the home screen. It runs after the history changes queued before
 * it.
 */
export function useGoBackOrOpen() {
  function queueGoBackOrOpen(fallback?: string) {
    queueHistoryChange(function goBackOrOpenFallback(writer) {
      return goBackOrOpen(writer, fallback)
    })
  }

  return { goBackOrOpen: queueGoBackOrOpen }
}
