import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { BrowserRouter, useNavigate } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import { defineHistoryOverlay } from "./historyOverlay"
import { useGoBackWhenRemoved } from "./useGoBackWhenRemoved"
import { useHistoryOverlay } from "./useHistoryOverlay"

const menuOverlay = defineHistoryOverlay("menu", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"

type ShownDocument = { _id: string } | null | undefined

function BrowserRouterInStrictMode({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <BrowserRouter>{children}</BrowserRouter>
    </StrictMode>
  )
}

async function renderScreenShowing(document: ShownDocument) {
  window.history.replaceState(null, "", pageBeforeScreen)
  const rendered = renderHook(
    function useScreen({ document }: { document: ShownDocument }) {
      useGoBackWhenRemoved("dune", document)

      return {
        menu: useHistoryOverlay(menuOverlay),
        navigate: useNavigate(),
      }
    },
    { wrapper: BrowserRouterInStrictMode, initialProps: { document } },
  )
  act(() => rendered.result.current.navigate(screenPath))
  await waitFor(() => expect(window.location.pathname).toBe(screenPath))

  return rendered
}

async function expectPathname(pathname: string) {
  await waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

describe("useGoBackWhenRemoved", () => {
  afterEach(cleanup)

  it("goes back when the document the screen shows is removed", async () => {
    const { rerender } = await renderScreenShowing({ _id: "dune" })

    rerender({ document: null })

    await expectPathname(pageBeforeScreen)
  })

  it("goes back only once the screen's overlays have closed", async () => {
    const { result, rerender } = await renderScreenShowing({ _id: "dune" })
    act(() => result.current.menu.open(true))
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))
    const historyGo = vi.spyOn(window.history, "go")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })

    rerender({ document: null })

    expect(historyGo).not.toHaveBeenCalled()
    act(() => result.current.menu.close())
    await expectPathname(pageBeforeScreen)
    expect(historyGo).toHaveBeenCalledTimes(2)
  })

  it("stays on a screen opened on a document that does not exist", async () => {
    const historyGo = vi.spyOn(window.history, "go")
    const historyReplaceState = vi.spyOn(window.history, "replaceState")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })
    const { rerender } = await renderScreenShowing(undefined)
    historyReplaceState.mockClear()

    rerender({ document: null })

    expect(historyGo).not.toHaveBeenCalled()
    expect(historyReplaceState).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(screenPath)
  })
})
