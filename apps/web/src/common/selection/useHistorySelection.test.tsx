import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import {
  defineHistoryOverlay,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"
import {
  historySelectionSchema,
  useHistorySelection,
} from "./useHistorySelection"
import { NavigationRouter } from "@oboku/react-router-navigation"

const selectionOverlay = defineHistoryOverlay(
  "selection",
  historySelectionSchema,
)

const drawerOverlay = defineHistoryOverlay("drawer", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"

type VisibleItemIds = readonly string[] | undefined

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

function renderSelection(visibleItemIds: VisibleItemIds) {
  return renderHook(
    function useSelection({
      visibleItemIds,
    }: {
      visibleItemIds: VisibleItemIds
    }) {
      return useHistorySelection(selectionOverlay, visibleItemIds)
    },
    { wrapper: NavigationRouterInStrictMode, initialProps: { visibleItemIds } },
  )
}

function renderSelectionUnderDrawer(visibleItemIds: VisibleItemIds) {
  return renderHook(
    function useSelectionUnderDrawer({
      visibleItemIds,
    }: {
      visibleItemIds: VisibleItemIds
    }) {
      return {
        selection: useHistorySelection(selectionOverlay, visibleItemIds),
        drawer: useHistoryOverlay(drawerOverlay),
      }
    },
    { wrapper: NavigationRouterInStrictMode, initialProps: { visibleItemIds } },
  )
}

function waitForPopState() {
  const hasPopped = Promise.withResolvers<void>()
  window.addEventListener(
    "popstate",
    function resolveOnPopState() {
      hasPopped.resolve()
    },
    { once: true },
  )

  return hasPopped.promise
}

async function goBackInBrowser() {
  const hasGoneBack = waitForPopState()
  window.history.back()
  await hasGoneBack
}

describe("useHistorySelection", () => {
  afterEach(cleanup)

  it("keeps every item that two taps select before the router shows the first", async () => {
    startOnScreen()
    const { result } = renderSelection(["dune", "emma"])

    act(function selectTwoItemsAsTwoTapsWould() {
      result.current.startSelection("dune")
      result.current.toggleSelection("emma")
    })

    await waitFor(function expectBothItemsSelected() {
      expect(result.current.selectedIds).toEqual(["dune", "emma"])
    })
    await act(goBackInBrowser)
    await waitFor(() => expect(result.current.isSelectionMode).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
  })

  it("drops the items that are no longer visible from its entry", async () => {
    startOnScreen()
    const { result, rerender } = renderSelection(["dune", "emma"])
    act(function selectDuneAndEmma() {
      result.current.startSelection("dune")
      result.current.toggleSelection("emma")
    })
    await waitFor(() => expect(result.current.selectedCount).toBe(2))

    rerender({ visibleItemIds: ["dune"] })
    rerender({ visibleItemIds: ["dune", "emma"] })

    await waitFor(function expectOnlyDuneSelected() {
      expect(result.current.selectedIds).toEqual(["dune"])
    })
  })

  it("keeps its entry while the items load", async () => {
    startOnScreen()
    const { result, rerender } = renderSelection(["dune"])
    act(() => result.current.startSelection("dune"))
    await waitFor(() => expect(result.current.isSelectionMode).toBe(true))
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    const updateCurrentEntry = vi.spyOn(navigation, "updateCurrentEntry")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    rerender({ visibleItemIds: undefined })
    rerender({ visibleItemIds: ["dune"] })

    expect(traverseTo).not.toHaveBeenCalled()
    expect(updateCurrentEntry).not.toHaveBeenCalled()
    expect(result.current.selectedIds).toEqual(["dune"])
  })

  it("stays closed when items hide before the router shows the entry beneath", async () => {
    startOnScreen()
    const hasClosed = Promise.withResolvers<void>()
    window.addEventListener(
      "popstate",
      function hideEmmaBeforeTheRouterReadsTheEntry() {
        rendered.rerender({ visibleItemIds: ["dune"] })
        hasClosed.resolve()
      },
      { once: true },
    )
    const rendered = renderSelection(["dune", "emma"])
    const { result } = rendered
    act(function selectDuneAndEmma() {
      result.current.startSelection("dune")
      result.current.toggleSelection("emma")
    })
    await waitFor(() => expect(result.current.selectedCount).toBe(2))

    act(() => result.current.clearSelection())
    await hasClosed.promise

    await waitFor(() => expect(result.current.isSelectionMode).toBe(false))
    expect(window.location.pathname).toBe(screenPath)
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("closes its entry when no selected item is visible", async () => {
    startOnScreen()
    const { result, rerender } = renderSelection(["dune", "emma"])
    act(() => result.current.startSelection("dune"))
    await waitFor(() => expect(result.current.isSelectionMode).toBe(true))
    const hasClosed = waitForPopState()

    rerender({ visibleItemIds: ["emma"] })

    await act(() => hasClosed)
    expect(window.location.pathname).toBe(screenPath)
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("closes its entry when its only item hides while an overlay above it closes", async () => {
    startOnScreen()
    const onPopState = vi.fn()
    window.addEventListener("popstate", onPopState)
    onTestFinished(function stopObservingPopState() {
      window.removeEventListener("popstate", onPopState)
    })
    const { result, rerender } = renderSelectionUnderDrawer(["dune", "emma"])
    act(() => result.current.selection.startSelection("dune"))
    await waitFor(() =>
      expect(result.current.selection.isSelectionMode).toBe(true),
    )
    act(() => result.current.drawer.open(true))
    await waitFor(() => expect(result.current.drawer.isOpen).toBe(true))

    act(() => result.current.drawer.close())
    rerender({ visibleItemIds: ["emma"] })

    await waitFor(function expectDrawerAndSelectionClosed() {
      expect(onPopState).toHaveBeenCalledTimes(2)
    })
    expect(window.location.pathname).toBe(screenPath)
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })
})
