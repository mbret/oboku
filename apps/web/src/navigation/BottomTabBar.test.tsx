import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../i18n/activateLocale"
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react"
import { type ReactNode, StrictMode } from "react"
import { MemoryRouter } from "react-router"
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { z } from "zod"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { BottomTabBar } from "./BottomTabBar"
import { defineHistoryOverlay, useHistoryOverlay } from "./historyOverlays"

vi.mock("../notifications/inbox/useUnreadNotificationsCount", () => ({
  useUnreadNotificationsCount: function useUnreadNotificationsCount() {
    return { unreadCount: 0 }
  },
}))
vi.mock("../common/OfflineIcon", () => ({
  OfflineIcon: function OfflineIcon() {
    return null
  },
}))

afterEach(cleanup)

const menuOverlay = defineHistoryOverlay("menu", z.literal(true))

function ScreenWithBottomTabBar({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <I18nProvider i18n={i18n}>
        <NavigationRouter>
          <BottomTabBar>{children}</BottomTabBar>
        </NavigationRouter>
      </I18nProvider>
    </StrictMode>
  )
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("BottomTabBar", () => {
  it("names each tab link after its destination", () => {
    render(
      <I18nProvider i18n={i18n}>
        <MemoryRouter initialEntries={["/library/books"]}>
          <BottomTabBar>{null}</BottomTabBar>
        </MemoryRouter>
      </I18nProvider>,
    )

    const linkNames = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label"))

    expect(linkNames).toEqual([
      "Home",
      "Library",
      "Sync",
      "Integrations",
      "Profile",
    ])
    expect(screen.getByRole("link", { name: "Library" })).toHaveProperty(
      "pathname",
      "/library",
    )
  })

  it("closes the screen's overlays before it opens a tab", async () => {
    window.history.replaceState(null, "", "/start")
    window.history.pushState(null, "", "/library/books")
    const { result } = renderHook(() => useHistoryOverlay(menuOverlay), {
      wrapper: ScreenWithBottomTabBar,
    })
    act(() => result.current.open(true))
    await waitFor(() => expect(result.current.isOpen).toBe(true))

    await userEvent.click(screen.getByRole("link", { name: "Home" }))

    await waitFor(() => expect(window.location.pathname).toBe("/"))
    window.history.back()
    await waitFor(function expectScreenWithoutOverlayShown() {
      expect(window.location.pathname).toBe("/library/books")
      expect(result.current.isOpen).toBe(false)
    })
  })
})
