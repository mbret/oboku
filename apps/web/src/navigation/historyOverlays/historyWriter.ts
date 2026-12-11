import type { NavigateFunction } from "react-router"
import {
  catchError,
  concat,
  concatMap,
  defer,
  EMPTY,
  filter,
  fromEvent,
  Observable,
  Subject,
  take,
} from "rxjs"
import { ROUTES } from "../routes"
import { readCurrentHistoryEntry, readOpenOverlays } from "./historyOverlay"

// The browser has one history, so the app has one queue of changes to it.
// Going back is async: the browser shows the entry beneath only in a later
// task. A change that ran in that time would act on the entry being left, so
// each change waits until the changes before it are done.
const historyChanges = new Subject<Observable<unknown>>()

historyChanges
  .pipe(
    concatMap(function applyAfterPreviousChanges(change) {
      return change.pipe(
        catchError(function reportFailedChange(error: unknown) {
          reportError(error)

          return EMPTY
        }),
      )
    }),
  )
  .subscribe()

/**
 * Queues a change of the browser history. It runs at once when no change is
 * pending, else once the changes queued before it are done. Read the history
 * inside `change`, so that the change builds on the changes before it.
 *
 * `change` writes to the history and returns an Observable that completes once
 * the history is ready for the next change: `EMPTY` after a push or a replace,
 * `closeOverlaysFrom` or `goBackOrOpen` after a back.
 */
export function queueHistoryChange(change: () => Observable<unknown>) {
  historyChanges.next(defer(change))
}

/**
 * The entry `delta` entries before the one that the browser shows, or
 * `undefined` when going back that far would leave the app.
 */
function findAppEntryBack(delta: number) {
  const { index } = readCurrentHistoryEntry()
  const isAppEntryBack = index !== undefined && index >= delta
  const shownEntryIndex = navigation.currentEntry?.index

  if (!isAppEntryBack || shownEntryIndex === undefined) return undefined

  return navigation.entries()[shownEntryIndex - delta]
}

function canGoBackInHistory(delta: number) {
  return findAppEntryBack(delta) !== undefined
}

/**
 * Goes back to the entry `delta` entries before the one that the browser
 * shows, and completes on the `popstate` that shows it. It errors when the
 * app has no such entry, or when the browser fails to go back, so the queue
 * never waits for a `popstate` that does not come.
 *
 * `navigation.traverseTo` goes to one entry of the app's window, so the
 * entries of frames, even a frame that is gone, do not count. A back that the
 * user starts at the same time shows another entry first, and the Observable
 * waits for the target.
 */
function goBackInHistory(delta: number) {
  return new Observable<unknown>(function goBackUntilTargetIsShown(subscriber) {
    const target = findAppEntryBack(delta)

    if (!target) {
      throw new Error(`The app has no entry ${delta} back in the history`)
    }

    const targetShown = fromEvent(window, "popstate")
      .pipe(
        filter(function isTargetShown() {
          return navigation.currentEntry?.key === target.key
        }),
        take(1),
      )
      .subscribe(subscriber)
    const back = navigation.traverseTo(target.key)

    // Both promises reject when the back fails, and the browser reports each
    // rejection that nothing handles.
    Promise.all([back.committed, back.finished]).catch(function failBack(
      error: unknown,
    ) {
      subscriber.error(error)
    })

    return targetShown
  })
}

/**
 * Goes back over the entry of the overlay at `firstIndexToClose` in the entry
 * that the browser shows, and over the entries of the overlays opened after
 * it. An index of no open overlay, such as `-1`, closes nothing. Call it
 * inside a change.
 */
export function closeOverlaysFrom(firstIndexToClose: number) {
  const openOverlayCount = readOpenOverlays(
    readCurrentHistoryEntry().state,
  ).length
  const overlayCountToClose = openOverlayCount - firstIndexToClose
  const isOverlayToClose = firstIndexToClose >= 0 && overlayCountToClose > 0

  if (!isOverlayToClose) return EMPTY

  return goBackInHistory(overlayCountToClose)
}

/**
 * Goes back one entry if the app has one. Otherwise it opens `defaultTo` in
 * place of the screen at `screenPathname`, or leaves the app from the home
 * screen. Call it inside a change.
 */
export function goBackOrOpen(
  navigate: NavigateFunction,
  screenPathname: string,
  defaultTo: string = ROUTES.HOME,
) {
  if (canGoBackInHistory(1)) return goBackInHistory(1)

  const isHomeScreen = screenPathname === ROUTES.HOME

  if (isHomeScreen) {
    navigate(-1)

    return EMPTY
  }

  navigate(defaultTo, { replace: true })

  return EMPTY
}

/**
 * Queues one change that closes the overlays of the screen that the browser
 * shows, then runs `openDestination`. `openDestination` navigates and returns
 * an Observable that completes once the history is ready, as a change does.
 */
export function leaveScreenThen(openDestination: () => Observable<unknown>) {
  queueHistoryChange(function leaveScreen() {
    return concat(closeOverlaysFrom(0), defer(openDestination))
  })
}
