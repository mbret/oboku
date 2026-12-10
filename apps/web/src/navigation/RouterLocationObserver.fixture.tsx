import { useEffect } from "react"
import { type Location, useLocation } from "react-router"

/** Reports each location that the router renders. */
export function RouterLocationObserver({
  onChange,
}: {
  onChange: (location: Location) => void
}) {
  const location = useLocation()

  useEffect(
    function reportRouterLocation() {
      onChange(location)
    },
    [location, onChange],
  )

  return null
}
