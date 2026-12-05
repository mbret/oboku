import {
  type ShelfComputedMetadata,
  type ShelfDocType,
  computeShelfMetadata,
} from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"

type DeprecatedDocType = {
  name: string
}

export const getCollectionComputedMetadata = (
  item?: DeepReadonlyObject<ShelfDocType & Partial<DeprecatedDocType>> | null,
): ShelfComputedMetadata => computeShelfMetadata(item?.metadata ?? [])
