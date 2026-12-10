import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react"
import { useLocation, useNavigate } from "react-router"
import { useLiveRef } from "reactjrx"

/**
 * One overlay's stake in the browser history. The provider owns the lifecycle;
 * the fields are mutated in place so a single object identity can be tracked
 * across renders without re-registering.
 */
export type ModalController = {
  hash: string | undefined
  synced: boolean
  onExit: () => void
  afterClose: (() => void) | undefined
}

type ModalHistoryContextValue = {
  register: (controller: ModalController) => () => void
  reserve: (controller: ModalController) => void
  close: (controller: ModalController, afterClose?: () => void) => void
  /**
   * Closes the overlay that owns the current history entry, and each overlay
   * whose entry is then current, then runs `next`. Runs `next` at once when no
   * overlay owns the current entry.
   */
  leaveOverlays: (next: () => void) => void
  isOverlayEntryCurrent: () => boolean
}

const ModalHistoryContext = createContext<ModalHistoryContextValue | undefined>(
  undefined,
)

/**
 * Resets the controller before notifying, so it reads as closed inside its
 * callbacks and the reconcile effect skips it when StrictMode runs it again.
 */
const dismissController = (
  controller: ModalController,
  afterClose: (() => void) | undefined,
) => {
  controller.hash = undefined
  controller.synced = false
  controller.afterClose = undefined
  controller.onExit()
  afterClose?.()
}

/**
 * Single owner of modal browser-history entries.
 *
 * A modal entry shares the exact same URL as the entry beneath it — only its
 * history `state.__oboku_modal` hash differs — so reserving and popping one is
 * visually invisible and just lets the back button dismiss the overlay.
 *
 * This provider centralises everything that concerns those entries:
 * - the registry of mounted overlay controllers (replaces the old module global),
 * - the single `useLocation` subscription that drives dismissal events,
 * - all navigation (push on reserve, pop on close),
 * - discarding "ghost" entries (a hash no mounted controller backs — e.g. one
 *   that survived a page reload, or whose overlay unmounted without dismissing),
 * - going back over an entry whose overlay closed before the entry became
 *   current, or unmounted while open (e.g. a route change left its screen),
 * - closing the overlays before a navigation that leaves the screen
 *   (`leaveOverlays`), so none of their entries stays in the history.
 *
 * Mount once inside the router, above any overlay consumer.
 */
export const ModalHistoryProvider = ({ children }: { children: ReactNode }) => {
  // Coordinates overlays through ModalController objects that are mutated in place and tracked by identity; keep this whole mechanism outside React Compiler alongside useDismissibleOverlay.
  // TODO: drop this opt-out once the controller registry no longer relies on in-place mutation.
  "use no memo"

  const navigate = useNavigate()
  const state = useLocation().state as { __oboku_modal?: string } | null
  const modalHash = state?.__oboku_modal
  const committedModalHashRef = useLiveRef(modalHash)

  const controllersRef = useRef<Set<ModalController>>(new Set())
  // True once the app has rested on a real (non-ghost) entry. We only discard
  // ghosts seen *before* this — i.e. the one we boot onto after a reload — so
  // the back button is never blank. See the guard below.
  const hasSettledRef = useRef(false)
  // The hash a boot-time ghost-pop is in flight for. `navigate(-1)` is async,
  // so without this React StrictMode (double-invoked mount effects) would fire
  // two `go(-1)` calls for one hash and skip the page beneath the modal too.
  const pendingGhostPopRef = useRef<string | undefined>(undefined)
  const closedBeforeCurrentHashesRef = useRef<Set<string>>(new Set())

  const value = useMemo<ModalHistoryContextValue>(() => {
    function findOverlayOwningCurrentEntry() {
      const currentHash = committedModalHashRef.current

      if (!currentHash) return undefined

      for (const controller of controllersRef.current) {
        if (controller.hash === currentHash) return controller
      }

      return undefined
    }

    function close(controller: ModalController, afterClose?: () => void) {
      const isControllerEntryCurrent =
        !!controller.hash && controller.hash === committedModalHashRef.current

      // The router renders a location inside a transition, so an entry
      // replaced, popped, or not rendered yet may never show up as current.
      if (!isControllerEntryCurrent) {
        if (controller.hash) {
          closedBeforeCurrentHashesRef.current.add(controller.hash)
        }
        dismissController(controller, afterClose)
        return
      }

      controller.afterClose = afterClose
      // Navigate first so any heavy work in the callback never delays the
      // overlay's closing animation.
      navigate(-1)
    }

    function leaveOverlays(next: () => void) {
      const overlay = findOverlayOwningCurrentEntry()

      if (!overlay) {
        next()
        return
      }

      close(overlay, function leaveOverlaysBeneath() {
        leaveOverlays(next)
      })
    }

    return {
      register: (controller) => {
        controllersRef.current.add(controller)

        // StrictMode unmounts and mounts an overlay again on its first render:
        // the second mount takes back the record its unmount made.
        if (controller.hash) {
          closedBeforeCurrentHashesRef.current.delete(controller.hash)
        }

        return function unregisterController() {
          controllersRef.current.delete(controller)

          const hashLeftInHistory = controller.hash

          if (hashLeftInHistory) {
            closedBeforeCurrentHashesRef.current.add(hashLeftInHistory)
          }
        }
      },
      reserve: (controller) => {
        const hash = `#modal-${crypto.randomUUID()}`

        controller.hash = hash
        controller.synced = false

        navigate(
          {
            hash: window.location.hash,
            search: window.location.search,
            pathname: window.location.pathname,
          },
          { state: { __oboku_modal: hash } },
        )
      },
      close,
      leaveOverlays,
      isOverlayEntryCurrent: function isOverlayEntryCurrent() {
        return !!findOverlayOwningCurrentEntry()
      },
    }
  }, [navigate, committedModalHashRef])

  useEffect(
    function reconcileControllersWithLocation() {
      let someControllerOwnsCurrent = false
      let isAfterCloseRunning = false

      for (const controller of controllersRef.current) {
        if (!controller.hash) continue

        if (controller.hash === modalHash) {
          someControllerOwnsCurrent = true
          controller.synced = true
        } else if (controller.synced) {
          // Our entry was the current one and no longer is: it was popped by
          // navigation.
          isAfterCloseRunning ||= controller.afterClose !== undefined
          dismissController(controller, controller.afterClose)
        }
      }

      if (modalHash && !someControllerOwnsCurrent) {
        const isClosedBeforeCurrent =
          closedBeforeCurrentHashesRef.current.has(modalHash)

        if (isClosedBeforeCurrent) {
          // A callback that opens a page adds it at once, and going back now
          // would undo it. The hash stays recorded, so the entry is popped
          // the next time it becomes current.
          if (!isAfterCloseRunning) {
            closedBeforeCurrentHashesRef.current.delete(modalHash)
            navigate(-1)
          }
          return
        }

        // A modal hash no mounted controller backs: a ghost. We discard it only
        // while booting (before resting on any real entry) — that is the entry
        // that survived a page reload, and popping it keeps the back button
        // from being blank. Cascades through stacked boot-time ghosts (distinct
        // hashes); the pending ref absorbs StrictMode's double invoke.
        //
        // Ghosts reached *later* via forward navigation are deliberately left
        // alone: landing on a stale modal entry is harmless and not worth the
        // complexity of preventing.
        if (
          !hasSettledRef.current &&
          pendingGhostPopRef.current !== modalHash
        ) {
          pendingGhostPopRef.current = modalHash
          navigate(-1)
        }
      } else {
        hasSettledRef.current = true
      }
    },
    [modalHash, navigate],
  )

  return (
    <ModalHistoryContext.Provider value={value}>
      {children}
    </ModalHistoryContext.Provider>
  )
}

export const useModalHistory = () => {
  // Coordinates overlays through ModalController objects that are mutated in place and tracked by identity; keep this whole mechanism outside React Compiler alongside useDismissibleOverlay.
  // TODO: drop this opt-out once the controller registry no longer relies on in-place mutation.
  "use no memo"

  const context = useContext(ModalHistoryContext)

  if (!context) {
    throw new Error(
      "useModalHistory must be used within a ModalHistoryProvider",
    )
  }

  return context
}
