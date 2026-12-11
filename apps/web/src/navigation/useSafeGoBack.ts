import { useLocation, useNavigate } from "react-router"
import {
  goBackOrOpen,
  queueHistoryChange,
} from "./historyOverlays/historyWriter"

/**
 * `goBack` goes back one entry if the app has one, else it opens `defaultTo`,
 * or the home screen, in place of the entry. It runs after the history changes
 * queued before it.
 */
export function useSafeGoBack() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  function goBack(defaultTo?: string) {
    queueHistoryChange(function goBackOrOpenDefault() {
      return goBackOrOpen(navigate, pathname, defaultTo)
    })
  }

  return { goBack }
}
