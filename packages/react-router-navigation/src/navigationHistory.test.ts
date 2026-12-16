import { afterEach, describe, expect, it, vi } from "vitest"
import {
  navigationNavigator,
  type LeaveScreenHook,
  onBeforeLeaveScreen,
  pushShownAddress,
  queueHistoryChange,
  traverseToEntry,
  updateShownEntryState,
} from "./navigationHistory"

function waitForQueuedChanges() {
  const { promise, resolve } = Promise.withResolvers<void>()

  queueHistoryChange(function resolveOnceChangesBeforeAreDone() {
    resolve()
  })

  return promise
}

function readStoredState(entry: NavigationHistoryEntry | null | undefined) {
  return Object(entry?.getState()).state
}

function readShownState() {
  return readStoredState(navigation.currentEntry)
}

function readShownKey() {
  return navigation.currentEntry?.key
}

async function openFreshEntry(pathname: string) {
  navigationNavigator.push(pathname, { screen: pathname })
  await waitForQueuedChanges()
}

function waitForLoad(target: HTMLIFrameElement) {
  return new Promise<void>(function resolveOnLoad(resolve) {
    target.addEventListener("load", function onFrameLoaded() {
      resolve()
    })
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the history queue", () => {
  it("applies two changes in a row in order", async () => {
    await openFreshEntry("/queue-in-order")
    const screenKey = readShownKey()

    pushShownAddress(() => ({ step: 1 }))
    pushShownAddress(() => ({ step: 2 }))
    await waitForQueuedChanges()

    expect(readShownState()).toEqual({ step: 2 })
    expect(location.pathname).toBe("/queue-in-order")

    const entries = navigation.entries()
    const shownIndex = navigation.currentEntry?.index ?? -1

    expect(readStoredState(entries[shownIndex - 1])).toEqual({ step: 1 })
    expect(entries[shownIndex - 2]?.key).toBe(screenKey)
  })

  it("applies a change made during a pending back to the entry beneath", async () => {
    await openFreshEntry("/queue-during-back")
    const screenKey = readShownKey()

    pushShownAddress(() => ({ overlay: true }))
    await waitForQueuedChanges()

    navigationNavigator.go(-1)
    updateShownEntryState((state) => ({ ...Object(state), updated: true }))
    await waitForQueuedChanges()

    expect(readShownKey()).toBe(screenKey)
    expect(readShownState()).toEqual({
      screen: "/queue-during-back",
      updated: true,
    })
  })

  it("runs an updater on the state of the shown entry", async () => {
    await openFreshEntry("/updater")

    function incrementCount(state: unknown) {
      const { count = 0 } = Object(state)

      return { ...Object(state), count: count + 1 }
    }

    updateShownEntryState(incrementCount)
    updateShownEntryState(incrementCount)
    await waitForQueuedChanges()

    expect(readShownState()).toEqual({ screen: "/updater", count: 2 })
  })

  it("goes back to an exact entry over the entry of a removed frame", async () => {
    await openFreshEntry("/exact-back")
    const screenKey = readShownKey()

    pushShownAddress(() => ({ overlay: true }))
    await waitForQueuedChanges()

    const frame = document.createElement("iframe")
    frame.src = URL.createObjectURL(
      new Blob(["<p>frame</p>"], { type: "text/html" }),
    )
    const frameLoaded = waitForLoad(frame)
    document.body.append(frame)
    await frameLoaded
    frame.contentWindow?.history.pushState(null, "")
    frame.remove()

    if (!screenKey) throw new Error("The screen entry has no key")

    const onTraversed = vi.fn()

    queueHistoryChange(function traverseToScreenEntry(writer) {
      return writer.traverseTo(screenKey).then(onTraversed)
    })
    await waitForQueuedChanges()

    expect(readShownKey()).toBe(screenKey)
    expect(onTraversed).toHaveBeenCalledWith(true)
  })

  it("goes back one entry of the app over the entry of a removed frame", async () => {
    await openFreshEntry("/frame-go-back")
    const screenKey = readShownKey()

    pushShownAddress(() => ({ overlay: true }))
    await waitForQueuedChanges()

    const frame = document.createElement("iframe")
    frame.src = URL.createObjectURL(
      new Blob(["<p>frame</p>"], { type: "text/html" }),
    )
    const frameLoaded = waitForLoad(frame)
    document.body.append(frame)
    await frameLoaded
    frame.contentWindow?.history.pushState(null, "")
    frame.remove()

    navigationNavigator.go(-1)
    await waitForQueuedChanges()

    expect(readShownKey()).toBe(screenKey)
  })

  it("does not report a navigation that a newer one interrupted, and goes on", async () => {
    await openFreshEntry("/interrupted")
    const reportErrorSpy = vi.spyOn(window, "reportError")
    const onNavigateError = vi.fn()
    navigation.addEventListener("navigateerror", onNavigateError, {
      once: true,
    })

    const onPushDone = vi.fn()

    queueHistoryChange(function pushThenGetInterrupted(writer) {
      const push = writer.pushState({ interrupted: true }).then(onPushDone)
      history.pushState(null, "", "/interrupted/second")

      return push
    })
    pushShownAddress(() => ({ afterInterruption: true }))
    await waitForQueuedChanges()

    expect(onNavigateError).toHaveBeenCalledOnce()
    expect(onNavigateError.mock.calls[0]?.[0].error).toMatchObject({
      name: "AbortError",
    })
    expect(onPushDone).toHaveBeenCalledWith(false)
    expect(reportErrorSpy).not.toHaveBeenCalled()
    expect(location.pathname).toBe("/interrupted/second")
    expect(readShownState()).toEqual({ afterInterruption: true })
  })

  it("reports a failed change, and goes on", async () => {
    await openFreshEntry("/failed")
    const reportErrorSpy = vi.spyOn(window, "reportError").mockReturnValue()

    traverseToEntry("unknown-key")
    pushShownAddress(() => ({ afterFailure: true }))
    await waitForQueuedChanges()

    expect(reportErrorSpy).toHaveBeenCalledOnce()
    expect(reportErrorSpy.mock.calls[0]?.[0]).toMatchObject({
      name: "InvalidStateError",
    })
    expect(readShownState()).toEqual({ afterFailure: true })
  })
})

describe("leave-screen hooks", () => {
  it("run inside the push that opens another screen, before it", async () => {
    await openFreshEntry("/leave-screen")
    const screenKey = readShownKey()

    pushShownAddress(() => ({ overlay: true }))
    await waitForQueuedChanges()

    const leaveScreen = vi.fn<LeaveScreenHook>(
      function goBackToScreenEntry(writer) {
        if (!screenKey) throw new Error("The screen entry has no key")

        return writer.traverseTo(screenKey)
      },
    )
    const removeHook = onBeforeLeaveScreen(leaveScreen)

    pushShownAddress(() => ({ overlay: true, sameScreen: true }))
    navigationNavigator.push("/leave-screen/destination")
    await waitForQueuedChanges()
    removeHook()

    expect(leaveScreen).toHaveBeenCalledOnce()
    expect(leaveScreen.mock.calls[0]?.[1].pathname).toBe(
      "/leave-screen/destination",
    )
    expect(location.pathname).toBe("/leave-screen/destination")

    const shownIndex = navigation.currentEntry?.index ?? -1

    expect(navigation.entries()[shownIndex - 1]?.key).toBe(screenKey)
  })

  it("stop the push when one resolves false, and the hooks after it do not run", async () => {
    await openFreshEntry("/stopped-leave")
    const reportErrorSpy = vi.spyOn(window, "reportError")
    const stopLeave = vi.fn<LeaveScreenHook>(function stayOnScreen() {
      return false
    })
    const laterHook = vi.fn<LeaveScreenHook>()
    const removeStopLeave = onBeforeLeaveScreen(stopLeave)
    const removeLaterHook = onBeforeLeaveScreen(laterHook)
    const onPushDone = vi.fn()

    queueHistoryChange(function pushAnotherScreen(writer) {
      return writer.push("/stopped-leave/destination").then(onPushDone)
    })
    await waitForQueuedChanges()
    removeStopLeave()
    removeLaterHook()

    expect(stopLeave).toHaveBeenCalledOnce()
    expect(laterHook).not.toHaveBeenCalled()
    expect(onPushDone).toHaveBeenCalledWith(false)
    expect(location.pathname).toBe("/stopped-leave")
    expect(reportErrorSpy).not.toHaveBeenCalled()
  })
})

describe("the navigate handler", () => {
  it("lets a plain link load its page", async () => {
    await openFreshEntry("/link")
    const interceptSpy = vi.spyOn(NavigateEvent.prototype, "intercept")
    const { promise: navigateSeen, resolve: seeNavigate } =
      Promise.withResolvers<NavigateEvent>()
    const anchor = document.createElement("a")
    anchor.href = "/link/destination"
    document.body.append(anchor)

    navigation.addEventListener(
      "navigate",
      function keepTestPageLoaded(event) {
        event.preventDefault()
        seeNavigate(event)
      },
      { once: true },
    )
    anchor.click()
    const navigateEvent = await navigateSeen
    anchor.remove()

    expect(navigateEvent.navigationType).toBe("push")
    expect(interceptSpy).not.toHaveBeenCalled()
    expect(location.pathname).toBe("/link")
  })

  it("does not intercept a download link", async () => {
    await openFreshEntry("/download")
    const interceptSpy = vi.spyOn(NavigateEvent.prototype, "intercept")
    const { promise: navigateSeen, resolve: seeNavigate } =
      Promise.withResolvers<NavigateEvent>()
    const anchor = document.createElement("a")
    anchor.href = URL.createObjectURL(new Blob(["book"]))
    anchor.download = "book.epub"
    document.body.append(anchor)

    navigation.addEventListener("navigate", seeNavigate, { once: true })
    anchor.click()
    const navigateEvent = await navigateSeen
    anchor.remove()

    expect(navigateEvent.downloadRequest).toBe("book.epub")
    expect(interceptSpy).not.toHaveBeenCalled()
    expect(location.pathname).toBe("/download")
  })
})
