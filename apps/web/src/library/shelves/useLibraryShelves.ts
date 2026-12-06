import { useShelves } from "../../shelves/useShelves"
import { useMemo } from "react"
import { useSignalValue } from "reactjrx"
import { libraryShelvesFiltersSignal } from "./filters/states"
import { useShelf } from "../../shelves/useShelf"
import { useConfig } from "../../config/useConfig"

export const useLibraryShelves = () => {
  const { data: config } = useConfig()
  const { readingState, showNotInterestedCollections } = useSignalValue(
    libraryShelvesFiltersSignal,
  )

  const { data: shelves } = useShelves({
    isNotInterested: showNotInterestedCollections ? "with" : "none",
    readingState,
  })
  const { data: emptyShelf } = useShelf({
    id: config?.SHELF_EMPTY_ID,
    isNotInterested: showNotInterestedCollections ? "with" : "none",
  })

  const shelfIds = useMemo(() => {
    const shelvesWithEmpty =
      emptyShelf && emptyShelf.books.length > 0
        ? [emptyShelf, ...(shelves ?? [])]
        : shelves

    return shelvesWithEmpty?.map((shelf) => shelf._id)
  }, [shelves, emptyShelf])

  return { data: shelfIds }
}
