import { Logger } from "@nestjs/common"

export const logger = new Logger("sync.books")

/**
 * A metadata refresh is best-effort: its failure must never fail the sync.
 */
export function logMetadataRefreshFailure(error: unknown) {
  logger.error(error)
}
