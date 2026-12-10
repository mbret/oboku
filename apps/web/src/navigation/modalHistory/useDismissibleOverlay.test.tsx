import { act, cleanup, render, waitFor } from "@testing-library/react"
import { StrictMode, useEffect, useState } from "react"
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ModalHistoryProvider } from "./ModalHistory"
import {
  type OverlayCloseFn,
  useDismissibleOverlay,
} from "./useDismissibleOverlay"

/**
 * The provider + hook keep an overlay's lifecycle in sync with a browser
 * history entry. There is no DOM of its own to assert on, so the observable
 * surface is:
 *  - the router location (the `__oboku_modal` token in history `state`, and the
 *    location `key` which tells us whether the pushed entry was popped), and
 *  - the consumer's `onClose` callback.
 *
 * Every test drives a real `MemoryRouter` and asserts on those two things.
 */

afterEach(() => {
  cleanup()
})

// Captured fresh on every render so the test can read the live values.
let latestClose: (afterClose?: () => void) => void
let latestNavigate: ReturnType<typeof useNavigate>
let currentLocation: ReturnType<typeof useLocation>

const Probe = () => {
  currentLocation = useLocation()
  latestNavigate = useNavigate()
  return null
}

const Overlay = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { close } = useDismissibleOverlay({ open, onClose })
  latestClose = close
  return null
}

const modalToken = () =>
  (currentLocation.state as { __oboku_modal?: string } | null)?.__oboku_modal

type Harness = {
  onClose: ReturnType<typeof vi.fn>
  /** Open the overlay and wait until its history entry is reserved. */
  open: () => Promise<void>
  /** Open the overlay without waiting for its history entry to show. */
  openWithoutWaiting: () => void
  /** Press the browser/mobile back button (pops the entry directly). */
  back: () => Promise<void>
  /** Dismiss through the hook's returned `close` (optionally with a callback). */
  close: (afterClose?: () => void) => Promise<void>
  /** Flip `open` to false from the outside, bypassing `close`. */
  externalClose: () => Promise<void>
  /** True when we are back on the entry that existed before opening. */
  atBase: () => boolean
}

/**
 * Its effect runs after the overlay's, in the same flush, so `run` acts after
 * the overlay reserves its entry and before the router renders that entry.
 */
const RightAfterReserve = ({
  open,
  run,
}: {
  open: boolean
  run: (() => void) | undefined
}) => {
  useEffect(
    function runRightAfterReserve() {
      if (open) run?.()
    },
    [open, run],
  )

  return null
}

const setup = ({
  rightAfterReserve,
}: {
  rightAfterReserve?: () => void
} = {}): Harness => {
  const onClose = vi.fn()
  let setOpen!: (value: boolean) => void

  const Host = () => {
    const [open, setOpenState] = useState(false)
    setOpen = setOpenState

    return (
      <MemoryRouter initialEntries={["/"]}>
        <ModalHistoryProvider>
          <Probe />
          <Overlay
            open={open}
            // A faithful consumer: onClose flips its own state to false.
            onClose={() => {
              onClose()
              setOpenState(false)
            }}
          />
          <RightAfterReserve open={open} run={rightAfterReserve} />
        </ModalHistoryProvider>
      </MemoryRouter>
    )
  }

  render(<Host />)
  const baseKey = currentLocation.key

  return {
    onClose,
    openWithoutWaiting: () => {
      act(() => setOpen(true))
    },
    open: async () => {
      act(() => setOpen(true))
      await waitFor(() => expect(modalToken()).toBeTruthy())
    },
    back: async () => {
      act(() => latestNavigate(-1))
      await waitFor(() => expect(modalToken()).toBeUndefined())
    },
    close: async (afterClose) => {
      act(() => latestClose(afterClose))
      await waitFor(() => expect(modalToken()).toBeUndefined())
    },
    externalClose: async () => {
      act(() => setOpen(false))
      await waitFor(() => expect(modalToken()).toBeUndefined())
    },
    atBase: () => currentLocation.key === baseKey,
  }
}

describe("useDismissibleOverlay", () => {
  describe("opening", () => {
    it("does not push a history entry or call onClose while closed", () => {
      const { onClose, atBase } = setup()

      expect(modalToken()).toBeUndefined()
      expect(atBase()).toBe(true)
      expect(onClose).not.toHaveBeenCalled()
    })

    it("pushes a dedicated history entry when opened", async () => {
      const { open, onClose, atBase } = setup()

      await open()

      expect(modalToken()).toBeTruthy()
      expect(atBase()).toBe(false)
      // Opening must never be mistaken for a dismissal.
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe("dismissing via back navigation", () => {
    it("calls onClose exactly once and pops the entry", async () => {
      const { open, back, onClose, atBase } = setup()

      await open()
      await back()

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(modalToken()).toBeUndefined()
      expect(atBase()).toBe(true)
    })

    it("does not leave a dangling entry or double-fire onClose", async () => {
      const { open, back, onClose, atBase } = setup()

      await open()
      await back()
      // Give any stray reconciling pop a chance to (wrongly) run.
      await waitFor(() => expect(atBase()).toBe(true))

      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  describe("dismissing via the returned close()", () => {
    it("calls onClose exactly once and pops the entry", async () => {
      const { open, close, onClose, atBase } = setup()

      await open()
      await close()

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(modalToken()).toBeUndefined()
      expect(atBase()).toBe(true)
    })

    it("runs the afterClose callback once the entry is popped", async () => {
      const { open, close } = setup()
      const afterClose = vi.fn()

      await open()
      await close(afterClose)

      expect(afterClose).toHaveBeenCalledTimes(1)
    })

    it("still runs afterClose together with onClose", async () => {
      const { open, close, onClose } = setup()
      const afterClose = vi.fn()

      await open()
      await close(afterClose)

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(afterClose).toHaveBeenCalledTimes(1)
    })
  })

  describe("dismissing via close() when the overlay's entry is not the current one", () => {
    it("runs onClose and afterClose without going back when the entry was replaced before it synced", async () => {
      const { openWithoutWaiting, onClose, atBase } = setup({
        rightAfterReserve: () => latestNavigate("/", { replace: true }),
      })
      const afterClose = vi.fn()

      openWithoutWaiting()
      expect(modalToken()).toBeUndefined()
      expect(atBase()).toBe(false)
      const keyBeforeClose = currentLocation.key
      act(() => latestClose(afterClose))

      await waitFor(() => expect(afterClose).toHaveBeenCalledTimes(1))
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(currentLocation.key).toBe(keyBeforeClose)
    })

    it("runs onClose and afterClose when close comes before the router renders the entry", async () => {
      const afterClose = vi.fn()
      const { openWithoutWaiting, onClose } = setup({
        rightAfterReserve: () => latestClose(afterClose),
      })

      openWithoutWaiting()

      await waitFor(() => expect(afterClose).toHaveBeenCalledTimes(1))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("goes back over the entry when the router renders it after the overlay closed", async () => {
      const { openWithoutWaiting, atBase } = setup({
        rightAfterReserve: () => latestClose(),
      })

      openWithoutWaiting()

      await waitFor(() => expect(atBase()).toBe(true))
      expect(modalToken()).toBeUndefined()
    })

    it("skips the entry on back when the callback opened another page", async () => {
      const { openWithoutWaiting, atBase } = setup({
        rightAfterReserve: () => latestClose(() => latestNavigate("/details")),
      })

      openWithoutWaiting()
      await waitFor(() => expect(currentLocation.pathname).toBe("/details"))
      act(() => latestNavigate(-1))

      await waitFor(() => expect(atBase()).toBe(true))
      expect(modalToken()).toBeUndefined()
    })

    it("keeps the page that a callback opens when the entry sits beneath another overlay", async () => {
      let closeFirst!: OverlayCloseFn
      let closeSecond!: OverlayCloseFn
      let openFirst!: () => void

      const FirstOverlay = (props: { open: boolean; onClose: () => void }) => {
        closeFirst = useDismissibleOverlay(props).close
        return null
      }

      const SecondOverlay = (props: { open: boolean; onClose: () => void }) => {
        closeSecond = useDismissibleOverlay(props).close
        return null
      }

      const Host = () => {
        const [isFirstOpen, setFirstOpen] = useState(false)
        const [isSecondOpen, setSecondOpen] = useState(false)
        openFirst = () => setFirstOpen(true)

        return (
          <MemoryRouter initialEntries={["/"]}>
            <ModalHistoryProvider>
              <Probe />
              <FirstOverlay
                open={isFirstOpen}
                onClose={() => setFirstOpen(false)}
              />
              <SecondOverlay
                open={isSecondOpen}
                onClose={() => setSecondOpen(false)}
              />
              <RightAfterReserve
                open={isFirstOpen}
                run={function closeFirstAndOpenSecond() {
                  closeFirst()
                  setSecondOpen(true)
                }}
              />
            </ModalHistoryProvider>
          </MemoryRouter>
        )
      }

      render(<Host />)
      const baseKey = currentLocation.key

      act(() => openFirst())
      await waitFor(() => expect(modalToken()).toBeTruthy())
      act(() => closeSecond(() => latestNavigate("/details")))

      await waitFor(() => expect(currentLocation.pathname).toBe("/details"))
      act(() => latestNavigate(-1))
      await waitFor(() => expect(currentLocation.key).toBe(baseKey))
    })
  })

  describe("external close (open flipped to false, bypassing close)", () => {
    it("reconciles the dangling entry by popping it", async () => {
      const { open, externalClose, atBase } = setup()

      await open()
      await externalClose()

      expect(modalToken()).toBeUndefined()
      expect(atBase()).toBe(true)
    })

    it("does not echo back to onClose", async () => {
      const { open, externalClose, onClose } = setup()

      await open()
      await externalClose()
      // Let any late onExit echo settle before asserting.
      await waitFor(() => expect(onClose).not.toHaveBeenCalled())

      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe("repeated cycles", () => {
    it("reserves a fresh entry on every open", async () => {
      const { open, close } = setup()

      await open()
      const firstToken = modalToken()
      await close()

      await open()
      const secondToken = modalToken()

      expect(firstToken).toBeTruthy()
      expect(secondToken).toBeTruthy()
      expect(secondToken).not.toBe(firstToken)
    })

    it("fires onClose once per genuine dismissal across cycles", async () => {
      const { open, back, close, onClose } = setup()

      await open()
      await back()
      await open()
      await close()

      expect(onClose).toHaveBeenCalledTimes(2)
    })

    it("survives back-to-back external closes without leaking entries", async () => {
      const { open, externalClose, onClose, atBase } = setup()

      await open()
      await externalClose()
      expect(atBase()).toBe(true)

      await open()
      await externalClose()
      expect(atBase()).toBe(true)

      // Neither external close should ever reach onClose.
      expect(onClose).not.toHaveBeenCalled()
    })

    it("handles a mix of external close then genuine dismissal", async () => {
      const { open, externalClose, back, onClose, atBase } = setup()

      await open()
      await externalClose()
      expect(onClose).not.toHaveBeenCalled()

      // A subsequent real back-dismissal must still fire onClose exactly once.
      await open()
      await back()

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(atBase()).toBe(true)
    })
  })
})

describe("forward navigation into a dismissed modal entry", () => {
  it("is left alone (not bounced) once the app has settled", async () => {
    // We deliberately do not prevent forward navigation into a stale modal
    // entry — only blank *back* (the reload case) matters. After a normal
    // open/back, forwarding into the dead entry simply lands there.
    const { open, back, onClose, atBase } = setup()

    await open()
    await back()
    expect(atBase()).toBe(true)

    act(() => latestNavigate(1))

    await waitFor(() => expect(modalToken()).toBeTruthy())
    expect(atBase()).toBe(false)
    // Forwarding into a dead entry is not a dismissal of a live overlay.
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe("ModalHistoryProvider — ghost entries (reload)", () => {
  it("pops a modal entry that no overlay backs (e.g. survived a reload)", async () => {
    // Post-reload stack: a base entry plus a leftover modal entry whose hash was
    // never registered this session (the registry is wiped on reload). Both
    // entries share the same URL, mirroring real modal entries.
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: "/" },
          { pathname: "/", state: { __oboku_modal: "#modal-ghost" } },
        ]}
        initialIndex={1}
      >
        <ModalHistoryProvider>
          <Probe />
        </ModalHistoryProvider>
      </MemoryRouter>,
    )

    // The provider recognises the ghost and pops it, landing on the real base
    // entry. Had it done nothing the "#modal-ghost" token would still be current.
    await waitFor(() => expect(modalToken()).toBeUndefined())
    expect(currentLocation.pathname).toBe("/")
  })

  it("pops a ghost exactly once under StrictMode (no jump past the page beneath)", async () => {
    // Regression: StrictMode double-invokes mount effects. An unguarded
    // navigate(-1) fired twice, skipping two entries — e.g. reader + modal →
    // reader → home. The ghost must be popped once, landing on the page
    // directly beneath the modal.
    render(
      <StrictMode>
        <MemoryRouter
          initialEntries={[
            { pathname: "/" },
            { pathname: "/reader/book-1" },
            {
              pathname: "/reader/book-1",
              state: { __oboku_modal: "#modal-ghost" },
            },
          ]}
          initialIndex={2}
        >
          <ModalHistoryProvider>
            <Probe />
          </ModalHistoryProvider>
        </MemoryRouter>
      </StrictMode>,
    )

    await waitFor(() => expect(modalToken()).toBeUndefined())
    // Lands on the reader, NOT all the way back on home.
    expect(currentLocation.pathname).toBe("/reader/book-1")
  })

  it("leaves a live modal entry (backed by a mounted overlay) alone", async () => {
    let setOpen!: (value: boolean) => void

    const Host = () => {
      const [open, setOpenState] = useState(false)
      setOpen = setOpenState
      useDismissibleOverlay({ open, onClose: () => setOpenState(false) })
      return null
    }

    render(
      <MemoryRouter initialEntries={["/"]}>
        <ModalHistoryProvider>
          <Probe />
          <Host />
        </ModalHistoryProvider>
      </MemoryRouter>,
    )

    act(() => setOpen(true))

    await waitFor(() => expect(modalToken()).toBeTruthy())
    // Give the provider a chance to (wrongly) pop the live entry.
    await waitFor(() => expect(modalToken()).toBeTruthy())
    expect(modalToken()).toBeTruthy()
  })
})

describe("ModalHistoryProvider — an overlay that unmounts while open", () => {
  let setOpen!: (value: boolean) => void

  const OverlayScreen = () => {
    const [open, setOpenState] = useState(false)
    setOpen = setOpenState
    useDismissibleOverlay({ open, onClose: () => setOpenState(false) })
    return null
  }

  it("goes back over its entry when the user comes back onto it", async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/"]}>
          <ModalHistoryProvider>
            <Probe />
            <Routes>
              <Route path="/" element={<OverlayScreen />} />
              <Route path="/other" element={null} />
            </Routes>
          </ModalHistoryProvider>
        </MemoryRouter>
      </StrictMode>,
    )
    const baseKey = currentLocation.key

    act(() => setOpen(true))
    await waitFor(() => expect(modalToken()).toBeTruthy())
    act(() => latestNavigate("/other"))
    await waitFor(() => expect(currentLocation.pathname).toBe("/other"))

    act(() => latestNavigate(-1))

    await waitFor(() => expect(currentLocation.key).toBe(baseKey))
    expect(modalToken()).toBeUndefined()
  })

  it("leaves forward navigation alone after an overlay that was open on its first render", async () => {
    const onClose = vi.fn()
    const OpenOnMount = () => {
      const [open, setOpenState] = useState(true)
      useDismissibleOverlay({
        open,
        onClose: () => {
          onClose()
          setOpenState(false)
        },
      })
      return null
    }

    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/"]}>
          <ModalHistoryProvider>
            <Probe />
            <OpenOnMount />
          </ModalHistoryProvider>
        </MemoryRouter>
      </StrictMode>,
    )
    await waitFor(() => expect(modalToken()).toBeTruthy())

    act(() => latestNavigate(-1))
    await waitFor(() => expect(modalToken()).toBeUndefined())
    act(() => latestNavigate(1))

    await waitFor(() => expect(modalToken()).toBeTruthy())
    await waitFor(() => expect(modalToken()).toBeTruthy())
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
