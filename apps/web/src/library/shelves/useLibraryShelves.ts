import { useShelves } from "../../shelves/useShelves"
import { useMemo } from "react"
import { useSignalValue } from "reactjrx"
import { libraryShelvesFiltersSignal } from "./filters/states"
import { useIdsOfBooksWithoutShelf } from "../../shelves/useIdsOfBooksWithoutShelf"
import { useConfig } from "../../config/useConfig"

export const useLibraryShelves = () => {
  const { data: config } = useConfig()
  const { readingState, showNotInterestedCollections } = useSignalValue(
    libraryShelvesFiltersSignal,
  )
  const isNotInterested = showNotInterestedCollections ? "with" : "none"
  const emptyShelfId = config?.SHELF_EMPTY_ID

  const { data: shelves } = useShelves({ isNotInterested, readingState })
  const { data: idsOfBooksWithoutShelf } = useIdsOfBooksWithoutShelf({
    isNotInterested,
  })
  const hasBooksWithoutShelf = !!idsOfBooksWithoutShelf?.length

  const shelfIds = useMemo(() => {
    const ids = shelves?.map((shelf) => shelf._id)

    return emptyShelfId && hasBooksWithoutShelf
      ? [emptyShelfId, ...(ids ?? [])]
      : ids
  }, [shelves, emptyShelfId, hasBooksWithoutShelf])

  return { data: shelfIds }
}
