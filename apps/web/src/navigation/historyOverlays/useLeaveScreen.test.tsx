import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { BrowserRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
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

function Router({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <BrowserRouter>{children}</BrowserRouter>
    </StrictMode>
  )
}

function ScreenWithLeaveScreenLink({ children }: { children: ReactNode }) {
  return (
    <Router>
      <LeaveScreenLink to={destinationPath}>Leave the screen</LeaveScreenLink>
      {children}
    </Router>
  )
}

function ScreenWithLinkToItself({ children }: { children: ReactNode }) {
  return (
    <Router>
      <LeaveScreenLink to={screenPath}>Open the screen again</LeaveScreenLink>
      {children}
    </Router>
  )
}

function startOnScreen() {
  window.history.replaceState(null, "", pageBeforeScreen)
  window.history.pushState(null, "", screenPath)
}

function renderScreen(wrapper = ScreenWithLeaveScreenLink) {
  return renderHook(
    function useScreen() {
      return {
        book: useHistoryOverlay(bookOverlay),
        menu: useHistoryOverlay(menuOverlay),
        leaveScreen: useLeaveScreen().leaveScreen,
      }
    },
    { wrapper },
  )
}

function BookScreen({ pendingAction }: { pendingAction: Promise<void> }) {
  const book = useHistoryOverlay(bookOverlay)

  return (
    <>
      <button
        type="button"
        onClick={function openBook() {
          book.open({ bookId: "dune" })
        }}
      >
        Open the book
      </button>
      {book.isOpen && <p>Book open</p>}
      <button
        type="button"
        onClick={function closeBookOncePendingActionEnds() {
          pendingAction.then(book.close)
        }}
      >
        Start an action that closes the book
      </button>
    </>
  )
}

function LeaveScreenButton() {
  const { leaveScreen } = useLeaveScreen()

  return (
    <button
      type="button"
      onClick={function leaveForDestination() {
        leaveScreen(destinationPath)
      }}
    >
      Leave the screen
    </button>
  )
}

function renderBookScreen(pendingAction: Promise<void>) {
  render(
    <Router>
      <LeaveScreenButton />
      <Routes>
        <Route
          path={screenPath}
          element={<BookScreen pendingAction={pendingAction} />}
        />
        <Route path={destinationPath} element={<p>Destination</p>} />
      </Routes>
    </Router>,
  )
}

async function renderScreenWithBookAndMenuOpen(
  wrapper = ScreenWithLeaveScreenLink,
) {
  const rendered = renderScreen(wrapper)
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

  it("stays on the destination when an overlay of the screen it left closes afterwards", async () => {
    startOnScreen()
    const pendingAction = Promise.withResolvers<void>()
    renderBookScreen(pendingAction.promise)
    fireEvent.click(screen.getByRole("button", { name: "Open the book" }))
    await screen.findByText("Book open")
    fireEvent.click(
      screen.getByRole("button", {
        name: "Start an action that closes the book",
      }),
    )

    fireEvent.click(screen.getByRole("button", { name: "Leave the screen" }))
    await screen.findByText("Destination")
    const traverseTo = vi.spyOn(navigation, "traverseTo")
    onTestFinished(function restoreHistory() {
      vi.restoreAllMocks()
    })
    pendingAction.resolve()
    await pendingAction.promise

    expect(traverseTo).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe(destinationPath)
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

  it("replaces the screen's entry, as a link does, when its destination is the screen", async () => {
    startOnScreen()
    const { result } = await renderScreenWithBookAndMenuOpen(
      ScreenWithLinkToItself,
    )

    await userEvent.click(
      screen.getByRole("link", { name: "Open the screen again" }),
    )

    await waitFor(() => expect(result.current.book.isOpen).toBe(false))
    await act(goBackInBrowser)
    await expectPathname(pageBeforeScreen)
  })

  it("opens its destination once a close that goes back is done", async () => {
    startOnScreen()
    const { result } = await renderScreenWithBookAndMenuOpen()

    act(function closeMenuThenLeaveAsTwoQuickTapsWould() {
      result.current.menu.close()
      fireEvent.click(screen.getByRole("link", { name: "Leave the screen" }))
    })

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
