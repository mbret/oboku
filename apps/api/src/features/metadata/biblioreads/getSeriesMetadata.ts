import type { ShelfMetadata } from "@oboku/shared"
import { Logger } from "@nestjs/common"
import { getSeries } from "./getSeries.js"
import { toStackWithCauses } from "../../../http/stackWithCauses.js"

export const getSeriesMetadata = async (metadata: {
  title: string
  year?: string
}): Promise<ShelfMetadata | undefined> => {
  try {
    const series = await getSeries(metadata.title)

    if (!series) return undefined

    return {
      type: "biblioreads",
      title: series?.data.title,
      description: series?.data.desc,
    }
  } catch (e) {
    Logger.error(
      "Could not read the series from BiblioReads",
      toStackWithCauses(e),
    )

    return undefined
  }
}
