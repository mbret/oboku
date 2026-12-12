import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { BrowserRouter, useNavigate } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { z } from "zod"
import { ROUTES } from "../routes"
import { defineHistoryOverlay } from "./historyOverlay"
import { useCloseWhenRemoved } from "./useCloseWhenRemoved"
import { useGoBackWhenRemoved } from "./useGoBackWhenRemoved"
import { useHistoryOverlay } from "./useHistoryOverlay"

const menuOverlay = defineHistoryOverlay("menu", z.literal(true))
const documentDrawerOverlay = defineHistoryOverlay(
  "document-drawer",
  z.object({ documentId: z.string() }),
)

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

function useScreenReactingFirst(document: ShownDocument) {
  useGoBackWhenRemoved("dune", document)
  useCloseWhenRemoved(documentDrawerOverlay, document)
}

function useDrawerReactingFirst(document: ShownDocument) {
  useCloseWhenRemoved(documentDrawerOverlay, document)
  useGoBackWhenRemoved("dune", document)
}

/**
 * The app renders its drawers after its screens, so the screen reacts to a
 * removal first. `isDrawerReactingFirst` reverses that order.
 */
async function renderScreenShowing(
  document: ShownDocument,
  { isDrawerReactingFirst = false } = {},
) {
  window.history.replaceState(null, "", pageBeforeScreen)
  const useReactionsToRemoval = isDrawerReactingFirst
    ? useDrawerReactingFirst
    : useScreenReactingFirst
  const rendered = renderHook(
    function useScreen({ document }: { document: ShownDocument }) {
      useReactionsToRemoval(document)

      return {
        menu: useHistoryOverlay(menuOverlay),
        documentDrawer: useHistoryOverlay(documentDrawerOverlay),
        navigate: useNavigate(),
      }
    },
    { wrapper: BrowserRouterInStrictMode, initialProps: { document } },
  )
  act(() => rendered.result.current.navigate(screenPath))
  await waitFor(() => expect(window.location.pathname).toBe(screenPath))

  return rendered
}

function readShownEntryIndex() {
  const shownEntry = navigation.currentEntry

  if (!shownEntry) throw new Error("The browser shows no entry")

  return shownEntry.index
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

  it("closes the screen's overlays, then goes back", async () => {
    const { result, rerender } = await renderScreenShowing({ _id: "dune" })
    act(() => result.current.menu.open(true))
    await waitFor(() => expect(result.current.menu.isOpen).toBe(true))
    const indexBeforeRemoval = readShownEntryIndex()

    rerender({ document: null })

    await expectPathname(pageBeforeScreen)
    expect(indexBeforeRemoval - readShownEntryIndex()).toBe(2)
  })

  it.each([{ isDrawerReactingFirst: false }, { isDrawerReactingFirst: true }])(
    "goes back once when an overlay of the screen also closes itself (drawer reacting first: $isDrawerReactingFirst)",
    async ({ isDrawerReactingFirst }) => {
      const { result, rerender } = await renderScreenShowing(
        { _id: "dune" },
        { isDrawerReactingFirst },
      )
      act(() => result.current.documentDrawer.open({ documentId: "dune" }))
      await waitFor(() =>
        expect(result.current.documentDrawer.isOpen).toBe(true),
      )
      const indexBeforeRemoval = readShownEntryIndex()

      rerender({ document: null })

      await expectPathname(pageBeforeScreen)
      expect(indexBeforeRemoval - readShownEntryIndex()).toBe(2)
    },
  )

  it.each([{ isDrawerReactingFirst: false }, { isDrawerReactingFirst: true }])(
    "goes back when an overlay of the screen closes itself over another overlay (drawer reacting first: $isDrawerReactingFirst)",
    async ({ isDrawerReactingFirst }) => {
      const { result, rerender } = await renderScreenShowing(
        { _id: "dune" },
        { isDrawerReactingFirst },
      )
      act(() => result.current.menu.open(true))
      await waitFor(() => expect(result.current.menu.isOpen).toBe(true))
      act(() => result.current.documentDrawer.open({ documentId: "dune" }))
      await waitFor(() =>
        expect(result.current.documentDrawer.isOpen).toBe(true),
      )
      const indexBeforeRemoval = readShownEntryIndex()

      rerender({ document: null })

      await expectPathname(pageBeforeScreen)
      expect(indexBeforeRemoval - readShownEntryIndex()).toBe(3)
    },
  )

  it("opens the home screen in place of a screen that is the first entry of the app", async () => {
    window.history.replaceState(null, "", screenPath)
    const { rerender } = renderHook<void, { document: ShownDocument }>(
      function useScreen({ document }: { document: ShownDocument }) {
        useGoBackWhenRemoved("dune", document)
      },
      {
        wrapper: BrowserRouterInStrictMode,
        initialProps: { document: { _id: "dune" } },
      },
    )
    const historyLength = window.history.length

    rerender({ document: null })

    await expectPathname(ROUTES.HOME)
    expect(window.history.length).toBe(historyLength)
  })

  it("stays where the browser is when it already shows another screen", async () => {
    const { rerender } = await renderScreenShowing({ _id: "dune" })
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })
    const otherScreenPath = "/other-screen"
    window.history.pushState(null, "", otherScreenPath)

    rerender({ document: null })

    expect(traverseTo).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(otherScreenPath)
  })

  it("stays on a screen opened on a document that does not exist", async () => {
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    const historyReplaceState = vi.spyOn(window.history, "replaceState")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })
    const { rerender } = await renderScreenShowing(undefined)
    historyReplaceState.mockClear()

    rerender({ document: null })

    expect(traverseTo).not.toHaveBeenCalled()
    expect(historyReplaceState).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(screenPath)
  })
})
