import { act, cleanup, render, waitFor } from "@testing-library/react"
import { useLocation, useNavigate } from "react-router"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { ROUTES } from "./routes"
import { useGoBackOrReplaceWith } from "./goBackOrReplaceWith"

/**
 * `useGoBackOrReplaceWith` reasons about the real history, so these tests drive the
 * `NavigationRouter` (a `MemoryRouter` never touches the history). An entry that the
 * app did not write, like the one `renderAt` replaces, is the first entry of
 * the app, as a page opened by its address is.
 */

const BOOK_OPTIMIZE_PATH = "/books/book-1/optimize"

let latestGoBackOrReplaceWith: (fallback?: string) => void
let latestNavigate: ReturnType<typeof useNavigate>
let currentLocation: ReturnType<typeof useLocation>

const Probe = () => {
  currentLocation = useLocation()
  latestNavigate = useNavigate()
  latestGoBackOrReplaceWith = useGoBackOrReplaceWith().goBackOrReplaceWith

  return null
}

const renderAt = (url: string) => {
  window.history.replaceState(null, "", url)

  render(
    <NavigationRouter>
      <Probe />
    </NavigationRouter>,
  )
}

const currentUrl = () =>
  `${currentLocation.pathname}${currentLocation.search}${currentLocation.hash}`

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})

afterEach(() => {
  cleanup()
})

describe("useGoBackOrReplaceWith", () => {
  describe("with no entry to pop (deep link opened directly)", () => {
    it("falls back to home", async () => {
      renderAt(`${BOOK_OPTIMIZE_PATH}?tab=content`)

      act(() => latestGoBackOrReplaceWith())

      await waitFor(() => expect(currentUrl()).toBe(ROUTES.HOME))
    })

    it("replaces the entry with the provided fallback", async () => {
      renderAt(`${BOOK_OPTIMIZE_PATH}?tab=content`)

      act(() => latestGoBackOrReplaceWith("/books/book-1"))

      await waitFor(() => expect(currentUrl()).toBe("/books/book-1"))
    })

    it("replaces the entry instead of pushing one", async () => {
      renderAt(`${BOOK_OPTIMIZE_PATH}?tab=content`)
      const lengthBeforeFallback = window.history.length

      act(() => latestGoBackOrReplaceWith())

      await waitFor(() => expect(currentUrl()).toBe(ROUTES.HOME))
      expect(window.history.length).toBe(lengthBeforeFallback)
    })
  })

  describe("on a page opened by its address after another page of the app", () => {
    it("replaces the entry with the fallback instead of going back to the other page", async () => {
      renderAt("/books/book-1")

      act(() => latestNavigate("/profile/secrets"))
      await waitFor(() => expect(currentUrl()).toBe("/profile/secrets"))

      act(() => {
        window.history.pushState(
          null,
          "",
          "/integrations/server/connectors/new",
        )
      })
      await waitFor(() =>
        expect(currentUrl()).toBe("/integrations/server/connectors/new"),
      )

      act(() => latestGoBackOrReplaceWith("/integrations/server"))

      await waitFor(() => expect(currentUrl()).toBe("/integrations/server"))
    })
  })

  describe("with a pushed entry", () => {
    it("pops back to it", async () => {
      renderAt("/books/book-1")

      act(() => latestNavigate(`${BOOK_OPTIMIZE_PATH}?tab=content`))
      await waitFor(() =>
        expect(currentUrl()).toBe(`${BOOK_OPTIMIZE_PATH}?tab=content`),
      )

      act(() => latestGoBackOrReplaceWith())

      await waitFor(() => expect(currentUrl()).toBe("/books/book-1"))
    })

    it("still pops back to it after a replace-only navigation", async () => {
      // Regression: switching tab replaces the entry with `setSearchParams(…,
      // { replace: true })`. react-router rebuilds the whole history state on
      // replace, which used to wipe the flag this hook relied on, so back
      // wrongly fell through to home.
      renderAt("/books/book-1")

      act(() => latestNavigate(`${BOOK_OPTIMIZE_PATH}?tab=content`))
      await waitFor(() =>
        expect(currentUrl()).toBe(`${BOOK_OPTIMIZE_PATH}?tab=content`),
      )

      act(() =>
        latestNavigate(`${BOOK_OPTIMIZE_PATH}?tab=metadata`, { replace: true }),
      )
      await waitFor(() =>
        expect(currentUrl()).toBe(`${BOOK_OPTIMIZE_PATH}?tab=metadata`),
      )

      act(() => latestGoBackOrReplaceWith())

      await waitFor(() => expect(currentUrl()).toBe("/books/book-1"))
    })

    it("ignores the provided fallback", async () => {
      renderAt("/books/book-1")

      act(() => latestNavigate(`${BOOK_OPTIMIZE_PATH}?tab=content`))
      await waitFor(() =>
        expect(currentUrl()).toBe(`${BOOK_OPTIMIZE_PATH}?tab=content`),
      )

      act(() => latestGoBackOrReplaceWith(ROUTES.PROFILE))

      await waitFor(() => expect(currentUrl()).toBe("/books/book-1"))
    })
  })
})
