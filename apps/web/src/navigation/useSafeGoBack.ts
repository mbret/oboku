import { queueHistoryChange } from "@oboku/react-router-navigation"
import { ROUTES } from "./routes"

/**
 * `goBack` goes back one entry if the app has one. Otherwise it opens
 * `defaultTo`, or the home screen, in place of the shown entry, or leaves the
 * app from the home screen. It runs after the history changes queued before
 * it.
 */
export function useSafeGoBack() {
  function goBack(defaultTo: string = ROUTES.HOME) {
    queueHistoryChange(function goBackOrOpenDefault(writer) {
      const isHomeScreen = writer.shownUrl.pathname === ROUTES.HOME

      if (!writer.canGoBack() && !isHomeScreen) {
        return writer.replace(defaultTo)
      }

      return writer.go(-1)
    })
  }

  return { goBack }
}
