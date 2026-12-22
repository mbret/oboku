import { Logger } from "@nestjs/common"
import type createNano from "nano"

const logger = new Logger("MigrationService")

/**
 * Writes the documents of one user with one bulk write.
 *
 * @returns the ids of the documents that CouchDB refused, such as one that a
 * device changed after the migration read it.
 */
export const writeDocs = async (
  userDb: Pick<createNano.DocumentScope<unknown>, "bulk">,
  docs: unknown[],
  { migrationName }: { migrationName: string },
): Promise<ReadonlySet<string>> => {
  if (docs.length === 0) return new Set()

  const results = await userDb.bulk({ docs })
  const refusals = results.filter(({ error }) => error !== undefined)

  for (const { id, error } of refusals) {
    logger.warn(
      `${migrationName}: CouchDB refused ${id} (${error}), the next run migrates it`,
    )
  }

  return new Set(refusals.map(({ id }) => id))
}
