import { getReadingStateReachedProgress } from "@oboku/shared"
import { useBooks } from "../books/states"
import { useShelf } from "./useShelf"

export const useShelfReadingProgress = ({ id }: { id: string | undefined }) => {
  const { data: shelf } = useShelf({ id })
  const { data: books } = useBooks({ ids: shelf?.books })

  if (!books || books.length === 0) return undefined

  const totalProgressPercent = books.reduce(
    (acc, item) => acc + getReadingStateReachedProgress(item),
    0,
  )

  return totalProgressPercent / books.length
}
