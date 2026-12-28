import { sortBooksBy } from "../../books/helpers"
import { useBooks } from "../../books/states"
import { useMatchesDownloadState } from "../../download/useMatchesDownloadState"
import { useSignalValue } from "reactjrx"
import { libraryStateSignal } from "./states"

/**
 * The ids of the books the library shows, filtered and sorted by the library
 * state, or `undefined` while the books load, and while the downloaded books
 * load if the library filters by download state. The array keeps its
 * reference while the ids stay the same, through react-query's structural
 * sharing of the `select` result.
 */
export const useLibraryBooks = () => {
  const library = useSignalValue(libraryStateSignal)
  const {
    downloadState,
    isNotInterested,
    readingStates,
    sorting,
    tags: filteredTags,
  } = library
  const matchesDownloadState = useMatchesDownloadState(downloadState)

  const { data: bookIds } = useBooks({
    select: function selectVisibleBookIds(books) {
      if (!matchesDownloadState) return undefined

      const filteredBooks = books.filter(function matchesLibraryFilters(book) {
        if (!matchesDownloadState(book._id)) return false

        if (
          filteredTags?.length &&
          !book?.tags?.some((tagId) => filteredTags.includes(tagId))
        ) {
          return false
        }

        if (
          readingStates.length &&
          !readingStates.includes(book.readingStateCurrentState)
        ) {
          return false
        }

        if (isNotInterested !== "only" && book.isNotInterested) return false

        if (isNotInterested === "only" && !book.isNotInterested) return false

        return true
      })

      return sortBooksBy(filteredBooks, sorting).map((book) => book._id)
    },
  })

  return bookIds
}
