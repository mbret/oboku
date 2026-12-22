import { useBookIdsByList } from "../books/states"
import { useConfig } from "../config/useConfig"
import { useIdsOfBooksWithoutShelf } from "./useIdsOfBooksWithoutShelf"

/**
 * The ids of the books this device holds in a shelf, protected or not. For the
 * virtual shelf "Books without a shelf", they leave out the protected books
 * while the library is locked.
 */
export const useShelfBookIds = (id: string | undefined) => {
  const { data: config } = useConfig()
  const isEmptyShelf = id !== undefined && id === config?.SHELF_EMPTY_ID
  const shelfBookIds = useBookIdsByList({ field: "collections", id })
  const idsOfBooksWithoutShelf = useIdsOfBooksWithoutShelf({
    enabled: isEmptyShelf,
  })

  return {
    data: isEmptyShelf ? idsOfBooksWithoutShelf.data : shelfBookIds.data,
  }
}
