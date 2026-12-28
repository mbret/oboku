import { getReadingStateReachedProgress } from "@oboku/shared"
import { useBooks } from "../books/states"
import { useShelfBookIds } from "./useShelfBookIds"

export const useShelfReadingProgress = ({ id }: { id: string | undefined }) => {
  const { data: bookIds } = useShelfBookIds(id)
  const { data: books } = useBooks({ ids: bookIds, enabled: !!bookIds })

  if (!books || books.length === 0) return undefined

  const totalProgressPercent = books.reduce(
    (acc, item) => acc + getReadingStateReachedProgress(item),
    0,
  )

  return totalProgressPercent / books.length
}
