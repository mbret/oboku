import { createContext, type ReactNode, useContext, useState } from "react"
import { createPortal } from "react-dom"
import { Box, styled } from "@mui/material"

const coveredTopBarSelector =
  "&:has(> [data-top-bar-overlay]:not(:empty)) > :not([data-top-bar-overlay])"

const TopBarFrameBox = styled(Box)({
  position: "relative",
  [coveredTopBarSelector]: {
    visibility: "hidden",
  },
})

const TopBarOverlayBox = styled(Box)(function styleTopBarOverlayBox({ theme }) {
  return {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: theme.zIndex.appBar,
  }
})

const TopBarOverlayContext = createContext<HTMLElement | null | undefined>(
  undefined,
)

/**
 * Renders a layout route's top bar, and lets its child routes cover it with
 * `TopBarOverlayPortal`.
 */
export function TopBarOverlayProvider({
  topBar,
  children,
}: {
  topBar: ReactNode
  children: ReactNode
}) {
  const [overlayElement, setOverlayElement] = useState<HTMLDivElement | null>(
    null,
  )

  return (
    <>
      <TopBarFrameBox>
        {topBar}
        <TopBarOverlayBox data-top-bar-overlay ref={setOverlayElement} />
      </TopBarFrameBox>
      <TopBarOverlayContext.Provider value={overlayElement}>
        {children}
      </TopBarOverlayContext.Provider>
    </>
  )
}

export function TopBarOverlayPortal({ children }: { children: ReactNode }) {
  const overlayElement = useContext(TopBarOverlayContext)

  if (overlayElement === undefined) {
    throw new Error(
      "TopBarOverlayPortal must be used within a TopBarOverlayProvider",
    )
  }

  if (!overlayElement) return null

  return createPortal(children, overlayElement)
}
