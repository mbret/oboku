import { useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { useLiveRef } from "reactjrx"
import { concat, defer, EMPTY } from "rxjs"
import {
  closeOverlaysFrom,
  goBackOrOpen,
  queueHistoryChange,
} from "./historyWriter"

/**
 * Goes back when the document a screen shows is removed. If overlays of the
 * screen are open, it closes them first. If the app cannot go back from the
 * screen, it opens the home screen in its place.
 *
 * A screen opened on an id that does not exist stays, so it can say that the
 * document is not found.
 */
export function useGoBackWhenRemoved(
  id: string | undefined,
  document: { _id: string } | null | undefined,
) {
  const navigateRef = useLiveRef(useNavigate())
  const screenPathnameRef = useLiveRef(useLocation().pathname)
  const [shownId, setShownId] = useState<string>()

  if (document && document._id !== shownId) {
    setShownId(document._id)
  }

  const isShownDocumentRemoved =
    document === null && id !== undefined && id === shownId

  useEffect(
    function goBackOnceDocumentIsRemoved() {
      if (!isShownDocumentRemoved) return

      const navigate = navigateRef.current
      const screenPathname = screenPathnameRef.current

      queueHistoryChange(function leaveScreenOfRemovedDocument() {
        const isScreenShown = window.location.pathname === screenPathname

        if (!isScreenShown) return EMPTY

        return concat(
          closeOverlaysFrom(0),
          defer(function goBackFromScreen() {
            return goBackOrOpen(navigate, screenPathname)
          }),
        )
      })
    },
    [isShownDocumentRemoved, navigateRef, screenPathnameRef],
  )
}
