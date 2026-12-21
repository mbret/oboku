import {
  addRxPlugin,
  createRxDatabase,
  removeRxDatabase,
  type RxDatabase,
} from "rxdb"
import {
  type ShelfCollection,
  shelfCollectionMethods,
  shelfConflictHandler,
  shelfSchema,
  shelfMigrationStrategies,
} from "./collections/shelf"
import { applyHooks } from "./middleware"
import {
  librarySyncSchema,
  librarySyncCollectionMethods,
  librarySyncConflictHandler,
  type LibrarySyncCollection,
  migrationStrategies as librarySyncMigrationStrategies,
} from "./collections/librarySync"
import { RxDBQueryBuilderPlugin } from "rxdb/plugins/query-builder"
import { wrappedValidateAjvStorage } from "rxdb/plugins/validate-ajv"
import { RxDBUpdatePlugin } from "rxdb/plugins/update"
import { RxDBMigrationPlugin } from "rxdb/plugins/migration-schema"
import { disableWarnings, RxDBDevModePlugin } from "rxdb/plugins/dev-mode"
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie"
import {
  type BookCollection,
  bookCollectionMethods,
  bookConflictHandler,
  bookSchema,
  bookSchemaMigrationStrategies,
} from "./collections/book"
import { tag, type TagCollection } from "./collections/tags"
import { link, type LinkCollection } from "./collections/link"
import {
  initializeSettings,
  type SettingsCollection,
  settingsCollectionMethods,
  settingsConflictHandler,
  settingsSchema,
  settingsSchemaMigrationStrategies,
} from "./collections/settings"
import { RxDBCleanupPlugin } from "rxdb/plugins/cleanup"
import { RxDBLeaderElectionPlugin } from "rxdb/plugins/leader-election"
import { catchError, from, map, switchMap } from "rxjs"
import { rethrow } from "../common/rxjs/operators"
import { secretCollection, type SecretCollection } from "./collections/secrets"
import {
  koreaderPushCollection,
  type KoreaderPushCollection,
} from "./collections/koreaderPush"
import {
  annotationCollection,
  type AnnotationCollection,
} from "./collections/annotation"
import { RXDB_DATABASE_NAME } from "./constants.shared"

// theses plugins does not get automatically added when building for production
addRxPlugin(RxDBQueryBuilderPlugin)
addRxPlugin(RxDBUpdatePlugin)
addRxPlugin(RxDBMigrationPlugin)
addRxPlugin(RxDBCleanupPlugin)
// used by RxDBCleanupPlugin
addRxPlugin(RxDBLeaderElectionPlugin)

if (import.meta.env.DEV) {
  disableWarnings()
  addRxPlugin(RxDBDevModePlugin)
}

type MyDatabaseCollections = {
  tag: TagCollection
  book: BookCollection
  link: LinkCollection
  settings: SettingsCollection
  obokucollection: ShelfCollection
  datasource: LibrarySyncCollection
  secret: SecretCollection
  koreaderpush: KoreaderPushCollection
  annotation: AnnotationCollection
}

export type Database = RxDatabase<MyDatabaseCollections, any, any, unknown>

export const createDatabase = (
  params: Partial<Parameters<typeof createRxDatabase>[0]> = {},
) => {
  const storage = getRxStorageDexie()
  const databasePromise = createRxDatabase<MyDatabaseCollections>({
    name: RXDB_DATABASE_NAME,
    // NOTICE: Schema validation can be CPU expensive and increases your build size.
    // You should always use a schema validation plugin in development mode.
    // For most use cases, you should not use a validation plugin in production.
    storage: import.meta.env.DEV
      ? wrappedValidateAjvStorage({
          storage,
        })
      : storage,
    multiInstance: true,
    cleanupPolicy: {
      /**
       * The minimum time in milliseconds for how long
       * a document has to be deleted before it is
       * purged by the cleanup.
       * [default=one month]
       */
      minimumDeletedTime: 1000 * 60 * 60 * 24 * 31, // one month,
      /**
       * The minimum amount of that that the RxCollection must have existed.
       * This ensures that at the initial page load, more important
       * tasks are not slowed down because a cleanup process is running.
       * [default=60 seconds]
       */
      minimumCollectionAge: 1000 * 60, // 60 seconds
      /**
       * After the initial cleanup is done,
       * a new cleanup is started after [runEach] milliseconds
       * [default=5 minutes]
       */
      runEach: 1000 * 60 * 5, // 5 minutes
      /**
       * If set to true,
       * RxDB will await all running replications
       * to not have a replication cycle running.
       * This ensures we do not remove deleted documents
       * when they might not have already been replicated.
       * [default=true]
       */
      awaitReplicationsInSync: true,
      /**
       * If true, it will only start the cleanup
       * when the current instance is also the leader.
       * This ensures that when RxDB is used in multiInstance mode,
       * only one instance will start the cleanup.
       * [default=true]
       */
      waitForLeadership: true,
    },
    ...params,
  })

  const database$ = from(databasePromise)

  return database$.pipe(
    switchMap((db) => {
      if (typeof window !== "undefined") {
        // @ts-expect-error
        window.db = db
      }

      const addCollections$ = from(
        db.addCollections({
          book: {
            schema: bookSchema,
            statics: bookCollectionMethods,
            migrationStrategies: bookSchemaMigrationStrategies,
            conflictHandler: bookConflictHandler,
          },
          link,
          tag,
          settings: {
            schema: settingsSchema,
            migrationStrategies: settingsSchemaMigrationStrategies,
            statics: settingsCollectionMethods,
            conflictHandler: settingsConflictHandler,
          },
          obokucollection: {
            schema: shelfSchema,
            statics: shelfCollectionMethods,
            migrationStrategies: shelfMigrationStrategies,
            conflictHandler: shelfConflictHandler,
          },
          datasource: {
            schema: librarySyncSchema,
            statics: librarySyncCollectionMethods,
            migrationStrategies: librarySyncMigrationStrategies,
            conflictHandler: librarySyncConflictHandler,
          },
          secret: secretCollection,
          koreaderpush: koreaderPushCollection,
          annotation: annotationCollection,
        }),
      )

      return addCollections$.pipe(
        switchMap(() => {
          applyHooks(db)

          return from(initializeSettings(db))
        }),
        map(() => db),
        catchError((error) => {
          return from(db.close()).pipe(rethrow(error))
        }),
      )
    }),
  )
}

/**
 * Removes the data that `createDatabase` stored. No instance of the database
 * must be open in the caller's tab.
 */
export const removeStoredDatabase = () =>
  removeRxDatabase(RXDB_DATABASE_NAME, getRxStorageDexie())
