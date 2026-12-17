import { Logger } from "@nestjs/common"
import { type StoredDirectives, sum } from "@oboku/shared"
import type createNano from "nano"
import { findAll, retryFn } from "../couch/dbHelpers.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"

const logger = new Logger("MigrationService")

/**
 * The directive that keeps a picked folder from being a shelf, as the
 * directives of a library sync stored it when the migrations were written.
 */
export const NOT_SHELF_DIRECTIVE = "not-shelf"

export type LibrarySyncDoc = {
  data_v2?: Readonly<Record<string, unknown>>
  directives?: ReadonlyArray<StoredDirectives>
  [field: string]: unknown
}

type LibrarySyncMigration = {
  /** Names the migration in the logs, such as `Dropbox folders to picks`. */
  name: string
  type: string
  /** The field of `data_v2` that marks a library sync to migrate. */
  legacyField: string
  /** The migrated library sync, or `undefined` to leave it as it is. */
  toMigrated: (librarySync: LibrarySyncDoc) => LibrarySyncDoc | undefined
}

/**
 * Migrates the library syncs of one user database with one bulk write.
 * Returns how many library syncs CouchDB updated.
 */
const migrateUserLibrarySyncs = async (
  userDb: Pick<createNano.DocumentScope<unknown>, "find" | "bulk">,
  { name, type, legacyField, toMigrated }: LibrarySyncMigration,
) => {
  const librarySyncs = await findAll(userDb, {
    selector: {
      rx_model: "datasource",
      type,
      [`data_v2.${legacyField}`]: { $exists: true },
    },
  })
  const docs = librarySyncs.flatMap(function toMigratedDoc(librarySync) {
    const migrated = toMigrated(librarySync)

    return migrated ? [migrated] : []
  })

  if (docs.length === 0) return 0

  const results = await userDb.bulk({ docs })

  for (const { id, error } of results) {
    if (error !== undefined) {
      logger.warn(
        `${name}: CouchDB refused library sync ${id} (${error}), the next run migrates it`,
      )
    }
  }

  return results.filter((result) => result.error === undefined).length
}

/**
 * Migrates the library syncs of type `type` that hold `data_v2.<legacyField>`
 * in every user database. A library sync that CouchDB refuses keeps its
 * legacy field until the next run, so the migration must remove that field.
 */
export const migrateLibrarySyncs = async (
  db: createNano.ServerScope,
  migration: LibrarySyncMigration,
) => {
  logger.log(`${migration.name}: starting`)

  const librarySyncsUpdatedPerUser = await mapUserDatabases(
    db,
    async function migrateLibrarySyncsOfUser({ dbName, email }, progress) {
      const userLibrarySyncsUpdated = await retryFn(
        function migrateLibrarySyncsOfUserDb() {
          return migrateUserLibrarySyncs(db.use(dbName), migration)
        },
      )

      if (userLibrarySyncsUpdated > 0) {
        logger.log(
          `${progress} ${email}: ${migration.name}: ${userLibrarySyncsUpdated} library sync(s) updated`,
        )
      }

      return userLibrarySyncsUpdated
    },
  )
  const usersMigrated = librarySyncsUpdatedPerUser.filter(
    (count) => count > 0,
  ).length
  const librarySyncsUpdated = sum(librarySyncsUpdatedPerUser)

  logger.log(
    `${migration.name}: ${usersMigrated} users, ${librarySyncsUpdated} library syncs updated`,
  )

  return { usersMigrated, librarySyncsUpdated }
}
