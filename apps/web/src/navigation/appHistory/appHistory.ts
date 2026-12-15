import {
  createPath,
  type Location,
  NavigationType,
  type Navigator,
  type To,
} from "react-router"
import { catchError, concatMap, defer, EMPTY, Subject } from "rxjs"

/**
 * The browser history of the app, built on the Navigation API.
 *
 * Every change to the history runs in one queue, in the order of the calls:
 * React Router's `navigate()` and `<Link>`, and the changes that features
 * queue with `queueHistoryChange`. A change runs once the changes before it
 * are done, so it always acts on the entry that the browser shows.
 */

export type AppHistorySnapshot = {
  location: Location
  navigationType: NavigationType
}

/**
 * What a change can do to the history. Each call acts at once on the entry
 * that the browser shows, and resolves once the browser is done with it.
 */
export type HistoryWriter = {
  /** The entry that the browser shows now. */
  readonly shownEntry: NavigationHistoryEntry
  /** The address of the shown entry. */
  readonly shownUrl: URL
  /** Whether going back one entry stays in the app. */
  canGoBack: () => boolean
  /**
   * Replaces the state of the shown entry with what `updater` returns for its
   * current state. It adds no entry.
   */
  updateState: (updater: (state: unknown) => unknown) => void
  /**
   * Adds an entry. When `to` is another screen, the leave-screen hooks run
   * first.
   */
  push: (to: To, state?: unknown) => Promise<void>
  /** Adds an entry with the address of the shown entry and a new state. */
  pushState: (state: unknown) => Promise<void>
  /**
   * Replaces the shown entry. When `to` is another screen, the leave-screen
   * hooks run first.
   */
  replace: (to: To, state?: unknown) => Promise<void>
  /** Goes to the entry of the app's window with this key. */
  traverseTo: (key: string) => Promise<void>
  /**
   * Goes `delta` entries back or forward. A delta past the app's entries
   * leaves the app, through `history.go`.
   */
  go: (delta: number) => Promise<void>
}

/** What a leave-screen hook can do: everything but adding an entry. */
export type LeaveScreenWriter = Omit<
  HistoryWriter,
  "push" | "pushState" | "replace"
>

export type LeaveScreenHook = (
  writer: LeaveScreenWriter,
  destination: URL,
) => Promise<void> | void

export type HistoryChange = (writer: HistoryWriter) => Promise<void> | void

function readShownEntry() {
  const shownEntry = navigation.currentEntry

  if (!shownEntry) {
    throw new Error("The document has no current history entry")
  }

  return shownEntry
}

function readEntryUrl(entry: NavigationHistoryEntry) {
  if (entry.url === null) {
    throw new Error("The history entry has no address")
  }

  return new URL(entry.url)
}

/**
 * Entries saved before the app stored its state in the Navigation API hold
 * React Router's state in `history.state`. `getState()` returns `undefined`
 * for them, so they read as having no state.
 */
function readSnapshot(navigationType: NavigationType): AppHistorySnapshot {
  const shownEntry = readShownEntry()
  const { pathname, search, hash } = readEntryUrl(shownEntry)

  return {
    location: {
      pathname,
      search,
      hash,
      state: shownEntry.getState() ?? null,
      key: shownEntry.id,
      mask: undefined,
    },
    navigationType,
  }
}

function toNavigationType(
  navigationType: NavigationCurrentEntryChangeEvent["navigationType"],
) {
  switch (navigationType) {
    case "push":
      return NavigationType.Push
    case "replace":
      return NavigationType.Replace
    default:
      return NavigationType.Pop
  }
}

// `getState()` returns a new copy on each call, so the snapshot is read once
// per change of the shown entry, and React reads that same object until the
// next one.
let shownSnapshot = readSnapshot(NavigationType.Pop)
const snapshotListeners = new Set<() => void>()

function publishShownEntry(navigationType: NavigationType) {
  shownSnapshot = readSnapshot(navigationType)

  for (const listener of snapshotListeners) listener()
}

export function getShownSnapshot() {
  return shownSnapshot
}

export function subscribeToShownEntry(listener: () => void) {
  snapshotListeners.add(listener)

  return function unsubscribeFromShownEntry() {
    snapshotListeners.delete(listener)
  }
}

navigation.addEventListener(
  "currententrychange",
  function publishCurrentEntry(event) {
    publishShownEntry(toNavigationType(event.navigationType))
  },
)

function isNavigationInsideApp(event: NavigateEvent) {
  const isAddressChange =
    event.navigationType === "push" || event.navigationType === "replace"
  const isDownload = event.downloadRequest !== null
  const isFormSubmission = event.formData !== null

  return (
    event.canIntercept && isAddressChange && !isDownload && !isFormSubmission
  )
}

// An intercepted navigation scrolls to the top and moves the focus by default.
// Opening an overlay pushes an entry with the same address, and neither should
// happen then. Traversals are left to the browser, which restores the scroll
// position as it does for `popstate`.
navigation.addEventListener(
  "navigate",
  function interceptNavigationInsideApp(event) {
    if (!isNavigationInsideApp(event)) return

    event.intercept({ scroll: "manual", focusReset: "manual" })
  },
)

function isInterruptedNavigation(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError"
}

/**
 * Resolves once the navigation is done. A navigation that a newer one
 * interrupted is done too: the newer one is what the user wanted.
 */
async function waitForNavigation({ committed, finished }: NavigationResult) {
  // TypeScript's DOM types mark both optional, as in a dictionary.
  if (!committed || !finished) {
    throw new Error("The navigation returned no promises")
  }

  // `finished` rejects with the same error as `committed`, and the browser
  // reports each rejection that nothing handles.
  committed.catch(function ignoreCommitErrorThatFinishedRejectsWith() {})

  try {
    await finished
  } catch (error) {
    if (!isInterruptedNavigation(error)) throw error
  }
}

function createHref(to: To) {
  return typeof to === "string" ? to : createPath(to)
}

function resolveDestination(to: To) {
  return new URL(createHref(to), readEntryUrl(readShownEntry()))
}

const leaveScreenHooks = new Set<LeaveScreenHook>()

/**
 * Registers a hook that runs before a push or a replace opens another screen,
 * inside the same change. It can go back over entries of the screen, such as
 * those of its open overlays, before the destination is added.
 */
export function onBeforeLeaveScreen(hook: LeaveScreenHook) {
  leaveScreenHooks.add(hook)

  return function removeLeaveScreenHook() {
    leaveScreenHooks.delete(hook)
  }
}

function traverseTo(key: string) {
  return waitForNavigation(navigation.traverseTo(key))
}

async function go(delta: number) {
  const target = navigation.entries()[readShownEntry().index + delta]

  if (!target) {
    history.go(delta)

    return
  }

  await traverseTo(target.key)
}

/**
 * Whether the entry that the browser shows now can go back without leaving
 * the app. Read it in an event handler, never during render: React does not
 * render again when it changes. Inside a change, use the writer's `canGoBack`.
 */
export function canGoBackInApp() {
  return readShownEntry().index > 0
}

function updateState(updater: (state: unknown) => unknown) {
  navigation.updateCurrentEntry({
    state: updater(readShownEntry().getState()),
  })
  // `updateCurrentEntry` sends no `currententrychange`.
  publishShownEntry(NavigationType.Replace)
}

const leaveScreenWriter: LeaveScreenWriter = {
  get shownEntry() {
    return readShownEntry()
  },
  get shownUrl() {
    return readEntryUrl(readShownEntry())
  },
  canGoBack: canGoBackInApp,
  updateState,
  traverseTo,
  go,
}

async function leaveScreenIfDestinationIsAnother(destination: URL) {
  const isAnotherScreen =
    destination.pathname !== readEntryUrl(readShownEntry()).pathname

  if (!isAnotherScreen) return

  for (const hook of leaveScreenHooks) {
    await hook(leaveScreenWriter, destination)
  }
}

async function navigateTo(
  to: To,
  state: unknown,
  historyBehavior: NavigationHistoryBehavior,
) {
  const destination = resolveDestination(to)

  await leaveScreenIfDestinationIsAnother(destination)
  await waitForNavigation(
    navigation.navigate(destination.href, {
      state,
      history: historyBehavior,
    }),
  )
}

const historyWriter: HistoryWriter = {
  get shownEntry() {
    return readShownEntry()
  },
  get shownUrl() {
    return readEntryUrl(readShownEntry())
  },
  canGoBack: canGoBackInApp,
  updateState,
  traverseTo,
  go,
  push: function push(to, state) {
    return navigateTo(to, state, "push")
  },
  pushState: function pushState(state) {
    return waitForNavigation(
      navigation.navigate(readEntryUrl(readShownEntry()).href, {
        state,
        history: "push",
      }),
    )
  },
  replace: function replace(to, state) {
    return navigateTo(to, state, "replace")
  },
}

const historyChanges = new Subject<HistoryChange>()

historyChanges
  .pipe(
    concatMap(function runAfterPreviousChanges(change) {
      return defer(function runChange() {
        return Promise.resolve(change(historyWriter))
      }).pipe(
        catchError(function reportFailedChange(error: unknown) {
          reportError(error)

          return EMPTY
        }),
      )
    }),
  )
  .subscribe()

/**
 * Queues a change of the history. It runs at once when no change is pending,
 * else once the changes queued before it are done. Read the history inside
 * `change`, through the writer, so that it builds on the changes before it.
 * A change that fails is reported, and the queue goes on.
 *
 * Never wait inside a change for a change queued after it: it runs only once
 * this one is done.
 */
export function queueHistoryChange(change: HistoryChange) {
  historyChanges.next(change)
}

/** Queues an update of the state of the entry that the browser shows. */
export function updateShownEntryState(updater: (state: unknown) => unknown) {
  queueHistoryChange(function updateStateOfShownEntry(writer) {
    writer.updateState(updater)
  })
}

/** Queues an entry with the address of the shown entry and a new state. */
export function pushShownAddress(stateOf: (shownState: unknown) => unknown) {
  queueHistoryChange(function pushShownAddressWithState(writer) {
    return writer.pushState(stateOf(writer.shownEntry.getState()))
  })
}

/** Queues a back, or a forward, to the entry with this key. */
export function traverseToEntry(key: string) {
  queueHistoryChange(function traverseToKey(writer) {
    return writer.traverseTo(key)
  })
}

/** React Router's navigator: its changes go through the queue. */
export const appNavigator: Navigator = {
  createHref,
  createURL: function createURL(to) {
    return new URL(createHref(to), window.location.origin)
  },
  encodeLocation: function encodeLocation(to) {
    const { pathname, search, hash } = new URL(
      createHref(to),
      window.location.origin,
    )

    return { pathname, search, hash }
  },
  push: function push(to, state) {
    queueHistoryChange(function pushFromRouter(writer) {
      return writer.push(to, state)
    })
  },
  replace: function replace(to, state) {
    queueHistoryChange(function replaceFromRouter(writer) {
      return writer.replace(to, state)
    })
  },
  go: function go(delta) {
    queueHistoryChange(function goFromRouter(writer) {
      return writer.go(delta)
    })
  },
}
