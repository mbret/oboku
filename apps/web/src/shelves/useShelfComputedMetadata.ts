import type { ShelfDocType } from "@oboku/shared"
import { useMemo } from "react"
import { getShelfComputedMetadata } from "./getShelfComputedMetadata"
import type { DeepReadonlyObject } from "rxdb"
import { useShelfDisplayTitle } from "./useShelfDisplayTitle"

export const useShelfComputedMetadata = (
  shelf?: DeepReadonlyObject<ShelfDocType> | null,
) => {
  const metadata = useMemo(() => getShelfComputedMetadata(shelf), [shelf])

  const displayTitle = useShelfDisplayTitle(metadata.title)

  return useMemo(
    () => ({
      ...metadata,
      displayTitle,
    }),
    [metadata, displayTitle],
  )
}
