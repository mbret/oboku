import { Logger } from "@nestjs/common"
import { toStackWithCauses } from "../../../http/stackWithCauses.js"

export const logger = new Logger("sync.books")

/**
 * A metadata refresh is best-effort: its failure must never fail the sync.
 */
export function logMetadataRefreshFailure(error: unknown) {
  logger.error(
    "Could not start the metadata refresh of a book",
    toStackWithCauses(error),
  )
}
