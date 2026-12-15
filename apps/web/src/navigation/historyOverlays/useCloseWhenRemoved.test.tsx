import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import { defineHistoryOverlay } from "./historyOverlay"
import { useCloseWhenRemoved } from "./useCloseWhenRemoved"
import { useHistoryOverlay } from "./useHistoryOverlay"
import { NavigationRouter } from "@oboku/react-router-navigation"

const drawerOverlay = defineHistoryOverlay(
  "drawer",
  z.object({ documentId: z.string() }),
)
const dialogOverlay = defineHistoryOverlay("dialog", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"

type ShownDocument = object | null | undefined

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

async function renderDrawerShowing(document: ShownDocument) {
  const rendered = renderHook(
    function useDrawerAndDialog({ document }: { document: ShownDocument }) {
      useCloseWhenRemoved(drawerOverlay, document)

      return {
        drawer: useHistoryOverlay(drawerOverlay),
        dialog: useHistoryOverlay(dialogOverlay),
      }
    },
    { wrapper: NavigationRouterInStrictMode, initialProps: { document } },
  )
  act(() => rendered.result.current.drawer.open({ documentId: "dune" }))
  await waitFor(() => expect(rendered.result.current.drawer.isOpen).toBe(true))

  return rendered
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

describe("useCloseWhenRemoved", () => {
  afterEach(cleanup)

  it("closes the overlay when the document it shows is removed", async () => {
    startOnScreen()
    const { result, rerender } = await renderDrawerShowing({})

    rerender({ document: null })

    await waitFor(() => expect(result.current.drawer.isOpen).toBe(false))
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("closes the overlay when its document is removed while an overlay above it closes", async () => {
    startOnScreen()
    const { result, rerender } = await renderDrawerShowing({})
    act(() => result.current.dialog.open(true))
    await waitFor(() => expect(result.current.dialog.isOpen).toBe(true))

    act(() => result.current.dialog.close())
    rerender({ document: null })

    await waitFor(function expectDrawerAndDialogClosed() {
      expect(result.current.dialog.isOpen).toBe(false)
      expect(result.current.drawer.isOpen).toBe(false)
    })
    await act(goBackInBrowser)
    await waitFor(function expectPageBeforeScreenShown() {
      expect(window.location.pathname).toBe(pageBeforeScreen)
    })
  })

  it("keeps the overlay open while its document loads again", async () => {
    startOnScreen()
    const { result, rerender } = await renderDrawerShowing({})
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    rerender({ document: undefined })

    expect(traverseTo).not.toHaveBeenCalled()
    expect(result.current.drawer.isOpen).toBe(true)
  })
})
