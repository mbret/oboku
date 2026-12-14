import { Logger } from "@nestjs/common"

export const logger = new Logger("sync.books")

/**
 * A metadata refresh is best-effort: its failure must never fail the sync.
 */
export const logMetadataRefreshFailure = (bookId: string) =>
  function logMetadataRefreshFailureOfBook(error: unknown) {
    logger.error(`book ${bookId}: metadata refresh not started`, error)
  }
