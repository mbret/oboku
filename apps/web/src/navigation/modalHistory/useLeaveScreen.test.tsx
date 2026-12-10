import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { StrictMode, useState } from "react"
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { ModalHistoryProvider } from "./ModalHistory"
import { useDismissibleOverlay } from "./useDismissibleOverlay"
import { useLeaveScreen } from "./useLeaveScreen"

afterEach(cleanup)

let currentLocation: ReturnType<typeof useLocation>
let latestNavigate: ReturnType<typeof useNavigate>
let latestLeaveScreen: ReturnType<typeof useLeaveScreen>["leaveScreen"]
let setOverlayOpen: (open: boolean) => void

function Probe() {
  currentLocation = useLocation()
  latestNavigate = useNavigate()
  return null
}

function ScreenWithOverlay({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false)
  const { leaveScreen, leaveScreenOnLinkClick } = useLeaveScreen()
  setOverlayOpen = setOpen
  latestLeaveScreen = leaveScreen
  useDismissibleOverlay({
    open,
    onClose: function closeOverlay() {
      onClose()
      setOpen(false)
    },
  })

  return (
    <Link
      to="/other"
      onClick={function leaveScreenForOther(event) {
        leaveScreenOnLinkClick(event, "/other")
      }}
    >
      Other
    </Link>
  )
}

function modalToken(): string | undefined {
  return currentLocation.state?.__oboku_modal
}

function renderScreen(initialEntries = ["/"]) {
  const onClose = vi.fn()

  render(
    <StrictMode>
      <MemoryRouter
        initialEntries={initialEntries}
        initialIndex={initialEntries.length - 1}
      >
        <ModalHistoryProvider>
          <Probe />
          <Routes>
            <Route path="/" element={<ScreenWithOverlay onClose={onClose} />} />
            <Route path="/other" element={null} />
            <Route path="/start" element={null} />
          </Routes>
        </ModalHistoryProvider>
      </MemoryRouter>
    </StrictMode>,
  )

  return { onClose, screenKey: currentLocation.key }
}

async function openOverlay() {
  act(() => setOverlayOpen(true))
  await waitFor(() => expect(modalToken()).toBeTruthy())
}

async function goBack() {
  act(() => latestNavigate(-1))
  await waitFor(() => expect(currentLocation.pathname).not.toBe("/other"))
}

describe("useLeaveScreen", () => {
  it("closes the open overlay and removes its entry before it opens the destination", async () => {
    const { onClose, screenKey } = renderScreen()
    await openOverlay()

    act(() => latestLeaveScreen("/other"))

    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))
    expect(onClose).toHaveBeenCalledTimes(1)
    await goBack()
    expect(currentLocation.key).toBe(screenKey)
    expect(modalToken()).toBeUndefined()
  })

  it("replaces the screen's entry, not the overlay's, when the destination replaces it", async () => {
    const { onClose } = renderScreen(["/start", "/"])
    await openOverlay()

    act(() => latestLeaveScreen("/other", { replace: true }))

    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))
    expect(onClose).toHaveBeenCalledTimes(1)
    await goBack()
    expect(currentLocation.pathname).toBe("/start")
  })

  it("opens the destination at once when no overlay is open", async () => {
    const { onClose, screenKey } = renderScreen()

    act(() => latestLeaveScreen("/other"))

    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))
    expect(onClose).not.toHaveBeenCalled()
    await goBack()
    expect(currentLocation.key).toBe(screenKey)
  })

  it("closes the open overlay before a link opens its destination", async () => {
    const { onClose, screenKey } = renderScreen()
    await openOverlay()

    await userEvent.click(screen.getByRole("link", { name: "Other" }))

    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))
    expect(onClose).toHaveBeenCalledTimes(1)
    await goBack()
    expect(currentLocation.key).toBe(screenKey)
    expect(modalToken()).toBeUndefined()
  })

  it("lets a link open its destination when no overlay is open", async () => {
    const { onClose, screenKey } = renderScreen()

    await userEvent.click(screen.getByRole("link", { name: "Other" }))

    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))
    expect(onClose).not.toHaveBeenCalled()
    await goBack()
    expect(currentLocation.key).toBe(screenKey)
  })
})
