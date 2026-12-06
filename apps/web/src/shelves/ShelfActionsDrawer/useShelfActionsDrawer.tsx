import { useEffect } from "react"
import { useCallback } from "react"
import { useRef } from "react"
import { signal, useSignalValue } from "reactjrx"

export const shelfActionDrawerState = signal<{
  openedWith: undefined | string
  lastId?: undefined | string
}>({
  key: "shelfActionDrawerState",
  default: { openedWith: undefined, lastId: undefined },
})

export const shelfActionDrawerChangesState = signal<
  undefined | [string, `delete`]
>({
  key: `shelfActionDrawerChangesState`,
})

export const useShelfActionsDrawer = (
  id: string | undefined,
  onChanges?: (change: `delete`) => void,
) => {
  const shelfActionDrawerChanges = useSignalValue(shelfActionDrawerChangesState)
  // we use this to only ever emit once every changes
  // this also ensure when first subscribing to the hook we do not trigger the previous changes
  const latestChangesEmittedRef = useRef(shelfActionDrawerChanges)

  const open = useCallback(() => {
    shelfActionDrawerState.update({ openedWith: id, lastId: id })
  }, [id])

  useEffect(() => {
    if (shelfActionDrawerChanges) {
      if (shelfActionDrawerChanges !== latestChangesEmittedRef.current) {
        const [changeForId, change] = shelfActionDrawerChanges
        if (changeForId === id) {
          onChanges?.(change)
          latestChangesEmittedRef.current = shelfActionDrawerChanges
        }
      }
    }
  }, [shelfActionDrawerChanges, onChanges, id])

  return {
    open,
  }
}
