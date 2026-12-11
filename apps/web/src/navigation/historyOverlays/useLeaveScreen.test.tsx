import {
  act,
  cleanup,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { BrowserRouter } from "react-router"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { z } from "zod"
import { defineHistoryOverlay } from "./historyOverlay"
import { LeaveScreenLink } from "./LeaveScreenLink"
import { useHistoryOverlay } from "./useHistoryOverlay"
import { useLeaveScreen } from "./useLeaveScreen"

const bookOverlay = defineHistoryOverlay(
  "book",
  z.object({ bookId: z.string() }),
)
const menuOverlay = defineHistoryOverlay("menu", z.literal(true))

const screenPath = "/screen"
const pageBeforeScreen = "/start"
const destinationPath = "/destination"

function ScreenWithLeaveScreenLink({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <BrowserRouter>
        <LeaveScreenLink to={destinationPath}>Leave the screen</LeaveScreenLink>
        {children}
      </BrowserRouter>
    </StrictMode>
  )
}

function startOnScreen() {
  window.history.replaceState(null, "", pageBeforeScreen)
  window.history.pushState(null, "", screenPath)
}

function renderScreen() {
  return renderHook(
    function useScreen() {
      return {
        book: useHistoryOverlay(bookOverlay),
        menu: useHistoryOverlay(menuOverlay),
        leaveScreen: useLeaveScreen().leaveScreen,
      }
    },
    { wrapper: ScreenWithLeaveScreenLink },
  )
}

async function renderScreenWithBookAndMenuOpen() {
  const rendered = renderScreen()
  act(() => rendered.result.current.book.open({ bookId: "dune" }))
  await waitFor(() => expect(rendered.result.current.book.isOpen).toBe(true))
  act(() => rendered.result.current.menu.open(true))
  await waitFor(() => expect(rendered.result.current.menu.isOpen).toBe(true))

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

async function expectPathname(pathname: string) {
  await waitFor(function expectPathnameShown() {
    expect(window.location.pathname).toBe(pathname)
  })
}

describe("useLeaveScreen", () => {
  afterEach(cleanup)

  it("closes the screen's overlays before it opens the destination", async () => {
    startOnScreen()
    const { result } = await renderScreenWithBookAndMenuOpen()

    act(() => result.current.leaveScreen(destinationPath))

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
    const { result } = await renderScreenWithBookAndMenuOpen()

    act(() => result.current.leaveScreen(destinationPath, { replace: true }))

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(pageBeforeScreen)
  })

  it("opens the destination at once when no overlay is open", async () => {
    startOnScreen()
    const { result } = renderScreen()

    act(() => result.current.leaveScreen(destinationPath))

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(screenPath)
  })
})

describe("LeaveScreenLink", () => {
  afterEach(cleanup)

  it("closes the screen's overlays before it opens its destination", async () => {
    startOnScreen()
    const { result } = await renderScreenWithBookAndMenuOpen()

    await userEvent.click(
      screen.getByRole("link", { name: "Leave the screen" }),
    )

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(screenPath)
    expect(result.current.book.isOpen).toBe(false)
    await act(goBackInBrowser)
    await expectPathname(pageBeforeScreen)
  })

  it("opens its destination as a link does when no overlay is open", async () => {
    startOnScreen()
    renderScreen()

    await userEvent.click(
      screen.getByRole("link", { name: "Leave the screen" }),
    )

    await expectPathname(destinationPath)
    await act(goBackInBrowser)
    await expectPathname(screenPath)
  })
})
