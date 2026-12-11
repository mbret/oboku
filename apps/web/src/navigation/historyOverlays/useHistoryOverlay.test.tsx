import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { BrowserRouter, useNavigate } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import { defineHistoryOverlay } from "./historyOverlay"
import { useHistoryOverlay } from "./useHistoryOverlay"

const bookOverlay = defineHistoryOverlay(
  "book",
  z.object({ bookId: z.string() }),
)
const menuOverlay = defineHistoryOverlay("menu", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"

function BrowserRouterInStrictMode({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <BrowserRouter>{children}</BrowserRouter>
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
    { wrapper: BrowserRouterInStrictMode },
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
    const historyGo = vi.spyOn(window.history, "go")
    const historyPushState = vi.spyOn(window.history, "pushState")
    const historyReplaceState = vi.spyOn(window.history, "replaceState")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(closeFromPendingAction)

    expect(historyGo).not.toHaveBeenCalled()
    expect(historyPushState).not.toHaveBeenCalled()
    expect(historyReplaceState).not.toHaveBeenCalled()
  })

  it("goes back once when the overlay closes twice before the router shows the entry beneath", async () => {
    startOnScreen()
    const { result } = renderBothOverlays()
    act(() => result.current.book.open({ bookId: "dune" }))
    await waitFor(() => expect(result.current.book.isOpen).toBe(true))
    const historyGo = vi.spyOn(window.history, "go")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    act(function closeTwiceAsADoubleTapWould() {
      result.current.book.close()
      result.current.book.close()
    })

    expect(historyGo).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
  })
})
