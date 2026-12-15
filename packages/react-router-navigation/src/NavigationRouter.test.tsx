import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import {
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router"
import { afterEach, describe, expect, it } from "vitest"
import { queueHistoryChange } from "./navigationHistory"
import { NavigationRouter } from "./NavigationRouter"

let latestNavigate: ReturnType<typeof useNavigate>

function Probe() {
  const location = useLocation()
  const navigationType = useNavigationType()
  latestNavigate = useNavigate()

  return (
    <p data-testid="probe">
      {`${location.pathname}${location.search} ${navigationType} ${JSON.stringify(location.state)}`}
    </p>
  )
}

function renderApp() {
  render(
    <StrictMode>
      <NavigationRouter>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <Link to="/router/linked?tab=1" state={{ from: "link" }}>
                  link
                </Link>
                <Probe />
              </>
            }
          />
        </Routes>
      </NavigationRouter>
    </StrictMode>,
  )
}

function readProbe() {
  return screen.getByTestId("probe").textContent
}

function waitForQueuedChanges() {
  const { promise, resolve } = Promise.withResolvers<void>()

  queueHistoryChange(function resolveOnceChangesBeforeAreDone() {
    resolve()
  })

  return promise
}

afterEach(() => {
  cleanup()
})

describe("NavigationRouter", () => {
  it("renders the address and the state of the shown entry", async () => {
    window.history.replaceState(null, "", "/router/start")
    renderApp()

    expect(readProbe()).toBe("/router/start REPLACE null")

    act(() => screen.getByText("link").click())

    await waitFor(() =>
      expect(readProbe()).toBe('/router/linked?tab=1 PUSH {"from":"link"}'),
    )
    expect(navigation.currentEntry?.getState()).toEqual({
      appIndex: 1,
      state: { from: "link" },
    })
  })

  it("adds one entry per navigate() under StrictMode, and goes back", async () => {
    window.history.replaceState(null, "", "/router/strict")
    renderApp()
    const startIndex = navigation.currentEntry?.index ?? -1

    act(() => latestNavigate("/router/strict/next"))
    await waitForQueuedChanges()

    expect(navigation.currentEntry?.index).toBe(startIndex + 1)
    await waitFor(() =>
      expect(readProbe()).toBe("/router/strict/next PUSH null"),
    )

    act(() => latestNavigate("/router/strict/replaced", { replace: true }))
    await waitFor(() =>
      expect(readProbe()).toBe("/router/strict/replaced REPLACE null"),
    )
    expect(navigation.currentEntry?.index).toBe(startIndex + 1)

    act(() => latestNavigate(-1))
    await waitFor(() => expect(readProbe()).toBe("/router/strict POP null"))
  })

  it("renders the last of several navigations started in a row", async () => {
    window.history.replaceState(null, "", "/router/burst")
    renderApp()

    act(() => {
      latestNavigate("/router/burst/1")
      latestNavigate("/router/burst/2")
      latestNavigate("/router/burst/3", { state: { last: true } })
    })
    await waitForQueuedChanges()

    await waitFor(() =>
      expect(readProbe()).toBe('/router/burst/3 PUSH {"last":true}'),
    )
  })

  it("reads an entry saved by React Router's history as having no state", () => {
    window.history.replaceState(
      { usr: { legacy: true }, key: "abc", idx: 3 },
      "",
      "/router/legacy",
    )
    renderApp()

    expect(readProbe()).toBe("/router/legacy REPLACE null")
  })
})
