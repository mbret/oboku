import { useEffect, useEffectEvent, useState } from "react"
import { useLocation } from "react-router"
import { queueHistoryChange } from "@oboku/react-router-navigation"
import { goBackOrReplaceWith } from "../goBackOrReplaceWith"
import { closeOverlaysFrom } from "./historyOverlay"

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
  const screenPathname = useLocation().pathname
  const [shownId, setShownId] = useState<string>()

  if (document && document._id !== shownId) {
    setShownId(document._id)
  }

  const isShownDocumentRemoved =
    document === null && id !== undefined && id === shownId

  const leaveScreen = useEffectEvent(function leaveScreen() {
    queueHistoryChange(async function leaveScreenOfRemovedDocument(writer) {
      const isScreenShown = writer.shownUrl.pathname === screenPathname

      if (!isScreenShown) return

      const isScreenEntryShown = await closeOverlaysFrom(writer, 0)

      if (!isScreenEntryShown) return

      return goBackOrReplaceWith(writer)
    })
  })

  useEffect(
    function goBackOnceDocumentIsRemoved() {
      if (!isShownDocumentRemoved) return

      leaveScreen()
    },
    [isShownDocumentRemoved],
  )
}
