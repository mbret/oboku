import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { useNavigate } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import {
  NavigationRouter,
  queueHistoryChange,
  updateShownEntryState,
} from "@oboku/react-router-navigation"
import { defineHistoryOverlay } from "./historyOverlay"
import { useHistoryOverlay } from "./useHistoryOverlay"

const bookOverlay = defineHistoryOverlay(
  "book",
  z.object({ bookId: z.string() }),
)
const menuOverlay = defineHistoryOverlay("menu", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"
const destinationPath = "/destination"

function NavigationRouterInStrictMode({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <NavigationRouter>{children}</NavigationRouter>
    </StrictMode>
  )
}

function startOnScreen() {
  window.history.replaceState(null, "", pageBeforeScreen)
  window.history.pushState(null, "", screenPath)
}

function renderBothOverlays() {
  return renderHook(
    function useBothOverlays() {
      return {
        book: useHistoryOverlay(bookOverlay),
        menu: useHistoryOverlay(menuOverlay),
        navigate: useNavigate(),
      }
    },
    { wrapper: NavigationRouterInStrictMode },
  )
}

async function goBackInBrowser() {
  const hasGoneBack = Promise.withResolvers<void>()
  window.addEventListener(
    "popstate",
    function resolveOnPopState() {
      hasGoneBack.resolve()
    },
    { once: true },
  )
  window.history.back()
  await hasGoneBack.promise
}

function reportErrorsInSpy() {
  const reportError = vi
    .spyOn(window, "reportError")
    .mockImplementation(function keepErrorOutOfTestRun() {})
  onTestFinished(function restoreReportError() {
    vi.restoreAllMocks()
  })

  return reportError
}

function waitForQueuedChanges() {
  const { promise, resolve } = Promise.withResolvers<void>()

  queueHistoryChange(function resolveOnceChangesBeforeAreDone() {
    resolve()
  })

  return promise
}

/**
 * The next traversal of the app takes the browser to `entry` instead, and
 * reports itself as interrupted, as when the user goes further back first.
 */
function goToEntryOnNextTraversal(entry: NavigationHistoryEntry) {
  const traverseInBrowser = navigation.traverseTo.bind(navigation)
  vi.spyOn(navigation, "traverseTo").mockImplementationOnce(
    function goToEntryInstead() {
      const interruption = new DOMException("Interrupted", "AbortError")
      const traversalToEntry = traverseInBrowser(entry.key)

      return {
        committed: Promise.reject(interruption),
        finished: traversalToEntry.finished?.then(
          function rejectAsInterrupted() {
            throw interruption
          },
        ),
      }
    },
  )
  onTestFinished(function restoreTraverseTo() {
    vi.restoreAllMocks()
  })
}

function readEntryBeforeShown(entryCount: number) {
  const shownEntryIndex = navigation.currentEntry?.index ?? 0
  const entry = navigation.entries()[shownEntryIndex - entryCount]

  if (!entry) throw new Error("The browser holds no such entry")

  return entry
}

function writeMoreOverlaysThanEntriesBeneath() {
  const shownEntryIndex = navigation.currentEntry?.index ?? 0
  const moreOverlaysThanEntriesBeneath = [
    { key: "menu", value: true },
    ...Array.from({ length: shownEntryIndex }, (_, index) => ({
      key: `overlay-${index}`,
      value: true,
    })),
  ]

  updateShownEntryState(() => ({
    openOverlays: moreOverlaysThanEntriesBeneath,
  }))
}

async function expectPathname(pathname: string) {
  await waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

async function renderWithBookAndMenuOpen() {
  const rendered = renderBothOverlays()
  act(() => rendered.result.current.book.open({ bookId: "dune" }))
  await waitFor(() => expect(rendered.result.current.book.isOpen).toBe(true))
  act(() => rendered.result.current.menu.open(true))
  await waitFor(() => expect(rendered.result.current.menu.isOpen).toBe(true))

  return rendered
}

async function addEntryInRemovedFrame() {
  const frame = document.createElement("iframe")
  const frameLoaded = Promise.withResolvers<void>()
  const frameUrl = URL.createObjectURL(
    new Blob(["<p>frame</p>"], { type: "text/html" }),
  )
  frame.addEventListener(
    "load",
    function resolveOnFrameLoad() {
      frameLoaded.resolve()
    },
    { once: true },
  )
  frame.src = frameUrl
  document.body.append(frame)
  await frameLoaded.promise
  URL.revokeObjectURL(frameUrl)

  if (!frame.contentWindow) throw new Error("The frame has no window")

  frame.contentWindow.history.pushState(null, "")
  frame.remove()
}

describe("useHistoryOverlay", () => {
  afterEach(cleanup)

  it("opens the overlay in a new entry, and back closes it", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()

    act(() => result.current.book.open({ bookId: "dune" }))

    await waitFor(function expectBookOverlayOpen() {
      expect(result.current.book.value).toEqual({ bookId: "dune" })
    })
    expect(window.location.pathname).toBe(screenPath)

    await act(goBackInBrowser)

    await waitFor(function expectBookOverlayClosed() {
      expect(result.current.book.isOpen).toBe(false)
    })
    expect(window.location.pathname).toBe(screenPath)
  })

  it("shows the overlay again when the app starts on its entry, as after a reload", async () => {
    startOnScreen()
    const firstRender = renderBothOverlays()
    act(() => firstRender.result.current.book.open({ bookId: "dune" }))
    await waitFor(() =>
      expect(firstRender.result.current.book.isOpen).toBe(true),
    )
    firstRender.unmount()

    const { result } = renderBothOverlays()

    expect(result.current.book.value).toEqual({ bookId: "dune" })
  })

  it("reads an overlay whose value does not match its schema as closed", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    const stateOfAnOlderVersion = {
      openOverlays: [
        { key: "book", value: { id: "dune" } },
        { key: "menu", value: true },
      ],
    }

    act(() =>
      result.current.navigate(screenPath, { state: stateOfAnOlderVersion }),
    )

    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))
    expect(result.current.book.isOpen).toBe(false)
  })

  it("replaces the value when the overlay is already open", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))

    act(() => result.current.book.open({ bookId: "emma" }))
    await waitFor(function expectEmmaShown() {
      expect(result.current.book.value).toEqual({ bookId: "emma" })
    })
    await act(goBackInBrowser)

    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
  })

  it("adds one entry when the overlay opens twice before the router shows it", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    const updateCurrentEntry = vi.spyOn(navigation, "updateCurrentEntry")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(function openTwiceAsADoubleTapWould() {
      result.current.book.open({ bookId: "dune" })
      result.current.book.open({ bookId: "dune" })
    })
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    await act(goBackInBrowser)

    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
    expect(updateCurrentEntry).not.toHaveBeenCalled()
  })

  it("builds each update on the value that the update before it wrote", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()

    act(function updateTwiceBeforeTheRouterRenders() {
      result.current.book.open({ bookId: "dune" })
      result.current.book.update(function withSequelOf(value) {
        return { bookId: `${value?.bookId} messiah` }
      })
    })

    await waitFor(function expectSequelShown() {
      expect(result.current.book.value).toEqual({ bookId: "dune messiah" })
    })
    await act(goBackInBrowser)
    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
  })

  it("closes the overlays opened after the one it closes", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    act(() => result.current.menu.open(true))
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))

    act(() => result.current.book.close())

    await waitFor(function expectBothOverlaysClosed() {
      expect(result.current.book.isOpen).toBe(false)
      expect(result.current.menu.isOpen).toBe(false)
    })
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("does nothing when a close runs after the user left the overlay", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    const closeFromPendingAction = result.current.book.close
    await act(goBackInBrowser)
    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    const navigate = vi.spyOn(navigation, "navigate")
    const updateCurrentEntry = vi.spyOn(navigation, "updateCurrentEntry")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(closeFromPendingAction)

    expect(traverseTo).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(updateCurrentEntry).not.toHaveBeenCalled()
  })

  it("goes back once when the overlay closes twice before the browser shows the entry beneath", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(function closeTwiceAsADoubleTapWould() {
      result.current.book.close()
      result.current.book.close()
    })

    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    expect(traverseTo).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe(screenPath)
  })

  it("closes the overlay over the entry that a removed frame added", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    await addEntryInRemovedFrame()

    act(result.current.book.close)

    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
  })

  it("opens the overlay again once the browser shows the entry beneath its close", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))

    act(function closeThenOpenAsTwoQuickTapsWould() {
      result.current.book.close()
      result.current.book.open({ bookId: "emma" })
    })

    await waitFor(function expectEmmaShown() {
      expect(result.current.book.value).toEqual({ bookId: "emma" })
    })
    await act(goBackInBrowser)
    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("closes both overlays when they close one after the other before the browser shows the entry beneath", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    act(() => result.current.menu.open(true))
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))

    act(function closeBothAsTwoTapsWould() {
      result.current.menu.close()
      result.current.book.close()
    })

    await waitFor(function expectBothOverlaysClosed() {
      expect(result.current.menu.isOpen).toBe(false)
      expect(result.current.book.isOpen).toBe(false)
    })
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("closes the overlays opened after the overlay whose value changes, and writes the value in its own entry", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()

    act(() => result.current.book.open({ bookId: "emma" }))

    await waitFor(function expectMenuClosedAndEmmaShown() {
      expect(result.current.menu.isOpen).toBe(false)
      expect(result.current.book.value).toEqual({ bookId: "emma" })
    })
    await act(goBackInBrowser)
    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
  })

  it("writes no value when another navigation takes the browser away from the overlay's entry first", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()
    goToEntryOnNextTraversal(readEntryBeforeShown(3))
    const updateCurrentEntry = vi.spyOn(navigation, "updateCurrentEntry")

    act(() => result.current.book.open({ bookId: "emma" }))
    await expectPathname(pageBeforeScreen)
    await waitForQueuedChanges()

    expect(updateCurrentEntry).not.toHaveBeenCalled()
  })

  it("reports a close that would leave the app, and goes on", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    const reportError = reportErrorsInSpy()
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    act(writeMoreOverlaysThanEntriesBeneath)
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))

    act(result.current.menu.close)
    act(() => result.current.book.open({ bookId: "dune" }))

    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(traverseTo).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(screenPath)
  })
})

describe("leaving the screen", () => {
  afterEach(cleanup)

  it("closes the screen's overlays before it opens the destination", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()

    act(() => result.current.navigate(destinationPath))

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(screenPath)
    expect(result.current.book.isOpen).toBe(false)
    expect(result.current.menu.isOpen).toBe(false)
    await act(goBackInBrowser)
    await expectPathname(pageBeforeScreen)
  })

  it("replaces the screen's entry when the destination replaces it", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()

    act(() => result.current.navigate(destinationPath, { replace: true }))

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(pageBeforeScreen)
  })

  it("stays on the destination when an overlay of the screen it left closes afterwards", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()
    const closeFromPendingAction = result.current.book.close
    act(() => result.current.navigate(destinationPath))
    await expectPathname(destinationPath)
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(closeFromPendingAction)
    await waitForQueuedChanges()

    expect(traverseTo).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(destinationPath)
  })

  it("opens no destination when another navigation takes the browser away from the screen first", async () => {
    startOnScreen()
    const { result } = await renderWithBookAndMenuOpen()
    const reportError = reportErrorsInSpy()
    goToEntryOnNextTraversal(readEntryBeforeShown(3))

    act(() => result.current.navigate(destinationPath))
    await expectPathname(pageBeforeScreen)
    await waitForQueuedChanges()

    expect(window.location.pathname).toBe(pageBeforeScreen)
    expect(reportError).toHaveBeenCalledTimes(1)
  })

  it("opens the destination when the browser holds no entry beneath the screen's overlays", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    const reportError = reportErrorsInSpy()
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    act(writeMoreOverlaysThanEntriesBeneath)
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))

    act(() => result.current.navigate(destinationPath))

    await expectPathname(destinationPath)
    expect(traverseTo).not.toHaveBeenCalled()
    expect(reportError).not.toHaveBeenCalled()
  })
})
