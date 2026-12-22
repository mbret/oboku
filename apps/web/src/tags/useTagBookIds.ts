import { useBookIdsByList } from "../books/states"

export const useTagBookIds = (id: string | undefined) =>
  useBookIdsByList({ field: "tags", id })
