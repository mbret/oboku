import {
  createPath,
  type Location,
  NavigationType,
  type Navigator,
  type To,
} from "react-router"
import { catchError, concatMap, defer, EMPTY, Subject } from "rxjs"
import { z } from "zod"

/**
 * The browser history of the app, built on the Navigation API.
 *
 * Every change to the history runs in one queue, in the order of the calls:
 * React Router's `navigate()` and `<Link>`, and the changes that features
 * queue with `queueHistoryChange`. A change runs once the changes before it
 * are done, so it always acts on the entry that the browser shows.
 */

export type NavigationSnapshot = {
  location: Location
  navigationType: NavigationType
}

/**
 * What a change can do to the history. Each call acts at once on the entry
 * that the browser shows. A navigation resolves once the browser is done with
 * it: `true` when the browser shows the entry it went to, `false` when it did
 * not go there: a newer navigation, such as the user's back, took the browser
 * elsewhere, or a leave-screen hook stopped it. A change with several steps
 * stops at a `false`.
 */
export type HistoryWriter = {
  /** The entry that the browser shows now. */
  readonly shownEntry: NavigationHistoryEntry
  /** The address of the shown entry. */
  readonly shownUrl: URL
  /** The state of the shown entry: what React Router reads as `location.state`. */
  readonly shownState: unknown
  /** Whether going back one entry stays in the app. */
  canGoBack: () => boolean
  /**
   * Replaces the state of the shown entry with what `updater` returns for its
   * current state. It adds no entry.
   */
  updateState: (updater: (state: unknown) => unknown) => void
  /**
   * Adds an entry. When `to` is another screen, the leave-screen hooks run
   * first, and a hook that resolves `false` stops the push.
   */
  push: (to: To, state?: unknown) => Promise<boolean>
  /** Adds an entry with the address of the shown entry and a new state. */
  pushState: (state: unknown) => Promise<boolean>
  /**
   * Replaces the shown entry. When `to` is another screen, the leave-screen
   * hooks run first, and a hook that resolves `false` stops the replace.
   */
  replace: (to: To, state?: unknown) => Promise<boolean>
  /** Goes to the entry of the app's window with this key. */
  traverseTo: (key: string) => Promise<boolean>
  /**
   * Goes `delta` entries back or forward. A delta past the app's entries
   * leaves the app, through `history.go`, and resolves `false`.
   */
  go: (delta: number) => Promise<boolean>
}

/** What a leave-screen hook can do: everything but adding an entry. */
export type LeaveScreenWriter = Omit<
  HistoryWriter,
  "push" | "pushState" | "replace"
>

/**
 * Resolves `false` to stop the push or the replace: it then adds no entry,
 * and the hooks after it do not run. Any other result lets it go on.
 */
export type LeaveScreenHook = (
  writer: LeaveScreenWriter,
  destination: URL,
) => unknown

export type HistoryChange = (writer: HistoryWriter) => unknown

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
 * What the app stores as the Navigation API state of an entry it writes.
 * `appIndex` counts the entries the app wrote before it since the page
 * loaded, so back can tell whether it stays in the app.
 */
const storedEntrySchema = z.object({
  appIndex: z.number().int().nonnegative(),
  state: z.unknown(),
})

/**
 * An entry the app did not write reads as the first entry of the app, with no
 * state: an entry opened by its address, written by another script, or saved
 * before the app stored its state in the Navigation API.
 */
function readStoredEntry(entry: NavigationHistoryEntry) {
  const storedEntry = storedEntrySchema.safeParse(entry.getState())

  return storedEntry.success
    ? storedEntry.data
    : { appIndex: 0, state: undefined }
}

function readShownStoredEntry() {
  return readStoredEntry(readShownEntry())
}

function readSnapshot(navigationType: NavigationType): NavigationSnapshot {
  const shownEntry = readShownEntry()
  const { pathname, search, hash } = readEntryUrl(shownEntry)

  return {
    location: {
      pathname,
      search,
      hash,
      state: readStoredEntry(shownEntry).state ?? null,
      key: shownEntry.id,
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

const appNavigationInfo = Symbol("app navigation")

function isAppNavigation(event: NavigateEvent) {
  return event.info === appNavigationInfo && event.canIntercept
}

// An intercepted navigation scrolls to the top and moves the focus by default.
// Opening an overlay pushes an entry with the same address, and neither should
// happen then. Only the navigations the app starts are intercepted: a plain
// link loads its page, and the browser restores the scroll position of a
// traversal as it does for `popstate`.
navigation.addEventListener("navigate", function interceptAppNavigation(event) {
  if (!isAppNavigation(event)) return

  event.intercept({ scroll: "manual", focusReset: "manual" })
})

function isInterruptedNavigation(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError"
}

/**
 * Resolves once the navigation is done, with whether the browser still shows
 * the entry it went to. A navigation that a newer one interrupted is done too,
 * with `false`: the newer one is what the user wanted.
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
    const reachedEntry = await finished

    return readShownEntry().id === reachedEntry.id
  } catch (error) {
    if (!isInterruptedNavigation(error)) throw error

    return false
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
 * those of its open overlays, before the destination is added, or stop the
 * push or the replace by resolving `false`.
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

    return false
  }

  return traverseTo(target.key)
}

/**
 * Whether the entry that the browser shows now can go back without leaving
 * the app. Read it in an event handler, never during render: React does not
 * render again when it changes. Inside a change, use the writer's `canGoBack`.
 */
export function canGoBack() {
  return readShownStoredEntry().appIndex > 0
}

function updateState(updater: (state: unknown) => unknown) {
  const { appIndex, state } = readShownStoredEntry()

  navigation.updateCurrentEntry({
    state: { appIndex, state: updater(state) },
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
  get shownState() {
    return readShownStoredEntry().state
  },
  canGoBack: canGoBack,
  updateState,
  traverseTo,
  go,
}

/** Resolves `false` when a leave-screen hook stops the navigation. */
async function leaveScreenIfDestinationIsAnother(destination: URL) {
  const isAnotherScreen =
    destination.pathname !== readEntryUrl(readShownEntry()).pathname

  if (!isAnotherScreen) return true

  for (const hook of leaveScreenHooks) {
    const isStoppedByHook =
      (await hook(leaveScreenWriter, destination)) === false

    if (isStoppedByHook) return false
  }

  return true
}

async function navigateTo(
  to: To,
  state: unknown,
  historyBehavior: "push" | "replace",
) {
  const destination = resolveDestination(to)
  const mayOpenDestination =
    await leaveScreenIfDestinationIsAnother(destination)

  if (!mayOpenDestination) return false

  return navigateToUrl(destination, state, historyBehavior)
}

function navigateToUrl(
  destination: URL,
  state: unknown,
  historyBehavior: "push" | "replace",
) {
  const shownAppIndex = readShownStoredEntry().appIndex
  const appIndex =
    historyBehavior === "push" ? shownAppIndex + 1 : shownAppIndex

  return waitForNavigation(
    navigation.navigate(destination.href, {
      state: { appIndex, state },
      history: historyBehavior,
      info: appNavigationInfo,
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
  get shownState() {
    return readShownStoredEntry().state
  },
  canGoBack: canGoBack,
  updateState,
  traverseTo,
  go,
  push: function push(to, state) {
    return navigateTo(to, state, "push")
  },
  pushState: function pushState(state) {
    return navigateToUrl(readEntryUrl(readShownEntry()), state, "push")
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
    return writer.pushState(stateOf(writer.shownState))
  })
}

/** Queues a back, or a forward, to the entry with this key. */
export function traverseToEntry(key: string) {
  queueHistoryChange(function traverseToKey(writer) {
    return writer.traverseTo(key)
  })
}

/** React Router's navigator: its changes go through the queue. */
export const navigationNavigator: Navigator = {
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
