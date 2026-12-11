import { useEffect, useState } from "react"
import { useLocation } from "react-router"
import { useLiveRef } from "reactjrx"
import { useSafeGoBack } from "../useSafeGoBack"
import { readOpenOverlays } from "./historyOverlay"

/**
 * Goes back when the document a screen shows is removed, once the screen's
 * overlays have closed: an overlay that shows the document closes itself when
 * the document is gone, and the screen goes back after it.
 *
 * A screen opened on an id that does not exist stays, so it can say that the
 * document is not found.
 */
export function useGoBackWhenRemoved(
  id: string | undefined,
  document: { _id: string } | null | undefined,
) {
  const location = useLocation()
  const goBackRef = useLiveRef(useSafeGoBack().goBack)
  const [shownId, setShownId] = useState<string>()

  if (document && document._id !== shownId) {
    setShownId(document._id)
  }

  const isShownDocumentRemoved =
    document === null && id !== undefined && id === shownId
  const hasOpenOverlays = readOpenOverlays(location.state).length > 0
  const shouldGoBack = isShownDocumentRemoved && !hasOpenOverlays

  useEffect(
    function goBackOnceDocumentIsRemoved() {
      if (shouldGoBack) goBackRef.current()
    },
    [shouldGoBack, goBackRef],
  )
}
