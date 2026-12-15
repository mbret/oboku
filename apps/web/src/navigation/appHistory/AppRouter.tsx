import {
  type ReactNode,
  startTransition,
  useLayoutEffect,
  useState,
} from "react"
import { Router } from "react-router"
import {
  appNavigator,
  getShownSnapshot,
  subscribeToShownEntry,
} from "./appHistory"

/**
 * React Router's `<Router>`, fed by the app history. Like `BrowserRouter`, it
 * renders a new location in a transition: `useSyncExternalStore` would render
 * it synchronously, outside the transition.
 */
export function AppRouter({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(getShownSnapshot)

  useLayoutEffect(function renderShownEntryInTransition() {
    function renderShownEntry() {
      startTransition(function setShownSnapshot() {
        setSnapshot(getShownSnapshot())
      })
    }

    const unsubscribe = subscribeToShownEntry(renderShownEntry)

    renderShownEntry()

    return unsubscribe
  }, [])

  return (
    <Router
      location={snapshot.location}
      navigationType={snapshot.navigationType}
      navigator={appNavigator}
    >
      {children}
    </Router>
  )
}
