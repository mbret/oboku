import type { ShelfDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useBookCoverUrl } from "../books/useBookCover"
import { useConfig } from "../config/useConfig"
import { selectHeldIds, useBookIds } from "../books/states"

export const useShelfCoverUri = (
  shelf?: DeepReadonlyObject<ShelfDocType> | null,
) => {
  const { data: config } = useConfig()
  const assetHash = shelf?.lastMetadataUpdatedAt?.toString()
  const { data: heldBookIds } = useBookIds({
    select: selectHeldIds(shelf?.books),
  })
  const { coverSrc: firstBookCoverSrc, hasCoverMetadata } = useBookCoverUrl({
    bookId: heldBookIds?.[0],
  })
  const urlParams = new URLSearchParams({
    ...(assetHash && {
      hash: assetHash,
    }),
  })

  if (!shelf) return { uri: undefined, hasCover: undefined }

  const hasCover = !!shelf.metadata?.find((metadata) => metadata.cover)

  if (!hasCover) {
    if (firstBookCoverSrc && hasCoverMetadata) {
      return {
        uri: firstBookCoverSrc,
        hasCover: true,
      }
    }

    return { uri: undefined, hasCover: false }
  }

  return {
    uri: `${config?.API_URL}/covers/collections/${shelf._id}?${urlParams.toString()}`,
    hasCover: true,
  }
}
