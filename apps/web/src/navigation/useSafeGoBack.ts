import { useLocation, useNavigate } from "react-router"
import { queueHistoryChange } from "./appHistory"
import { ROUTES } from "./routes"

/**
 * `goBack` goes back one entry if the app has one. Otherwise it opens
 * `defaultTo`, or the home screen, in place of the shown entry, or leaves the
 * app from the home screen. It decides once the history changes queued before
 * it are done, and navigates through the router.
 */
export function useSafeGoBack() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  function goBack(defaultTo: string = ROUTES.HOME) {
    queueHistoryChange(function goBackOrOpenDefault(writer) {
      const isHomeScreen = pathname === ROUTES.HOME

      if (!writer.canGoBack() && !isHomeScreen) {
        navigate(defaultTo, { replace: true })

        return
      }

      navigate(-1)
    })
  }

  return { goBack }
}
