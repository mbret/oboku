import type { ShelfDocType } from "@oboku/shared"
import { useMemo } from "react"
import { getCollectionComputedMetadata } from "./getShelfComputedMetadata"
import type { DeepReadonlyObject } from "rxdb"
import { useCollectionDisplayTitle } from "./useShelfDisplayTitle"

export const useCollectionComputedMetadata = (
  collection?: DeepReadonlyObject<ShelfDocType> | null,
) => {
  const metadata = useMemo(
    () => getCollectionComputedMetadata(collection),
    [collection],
  )

  const displayTitle = useCollectionDisplayTitle(metadata.title)

  return useMemo(
    () => ({
      ...metadata,
      displayTitle,
    }),
    [metadata, displayTitle],
  )
}
