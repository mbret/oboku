import {
  type HistoryWriter,
  queueHistoryChange,
} from "@oboku/react-router-navigation"
import { ROUTES } from "./routes"

/**
 * Goes back one entry if the app has one. Otherwise it replaces the shown
 * entry with `fallback`, or leaves the app from the home screen. Call it
 * inside a history change.
 */
export function goBackOrReplaceWith(
  writer: HistoryWriter,
  fallback: string = ROUTES.HOME,
) {
  const isHomeScreen = writer.shownUrl.pathname === ROUTES.HOME

  if (writer.canGoBack() || isHomeScreen) return writer.go(-1)

  return writer.replace(fallback)
}

/**
 * `goBackOrReplaceWith` goes back one entry if the app has one. Otherwise it
 * replaces the shown entry with `fallback`, or with the home screen, or leaves
 * the app from the home screen. It runs after the history changes queued
 * before it.
 */
export function useGoBackOrReplaceWith() {
  function queueGoBackOrReplaceWith(fallback?: string) {
    queueHistoryChange(function goBackOrReplaceWithFallback(writer) {
      return goBackOrReplaceWith(writer, fallback)
    })
  }

  return { goBackOrReplaceWith: queueGoBackOrReplaceWith }
}
