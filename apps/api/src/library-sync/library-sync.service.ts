import {
  type SourceType,
  ObokuErrorCode,
  ObokuSharedError,
  type SourceApiCredentials,
  parseSourceApiCredentials,
} from "@oboku/shared"
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common"
import { EventEmitter2 } from "@nestjs/event-emitter"
import * as Sentry from "@sentry/nestjs"
import { from, lastValueFrom } from "rxjs"
import type { AuthUser } from "../auth/auth.guard.js"
import { AppConfigService } from "../config/AppConfigService.js"
import { CouchService, emailToNameHex } from "../couch/couch.service.js"
import { atomicUpdate, findOne } from "../couch/dbHelpers.js"
import { CoversService } from "../covers/covers.service.js"
import {
  BooksMetadataRefreshEvent,
  ShelfMetadataRefreshEvent,
  Events,
} from "../events.js"
import { SyncReportPostgresService } from "../features/postgres/SyncReportPostgresService.js"
import { NotificationsService } from "../notifications/notifications.service.js"
import { getPlugin } from "../integrations/plugins/plugins.js"
import { withSourceErrorCodes } from "../integrations/plugins/throwSourceError.js"
import { InMemoryTaskQueueService } from "../queue/in-memory-task-queue.service.js"
import type {
  SynchronizeAbleLibrarySync,
  SynchronizeAbleItem,
} from "../integrations/plugins/types.js"
import { SyncReport } from "./sync/SyncReport.js"
import { synchronizeFromLibrarySync } from "./sync/synchronizeFromLibrarySync.js"

const toSyncErrorCode = (error: unknown) =>
  error instanceof ObokuSharedError
    ? error.code
    : ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL

const WRITE_QUEUE_NAME = "datasources.sync.write"

@Injectable()
export class LibrarySyncService implements OnModuleInit {
  private readonly logger = new Logger(LibrarySyncService.name)

  constructor(
    private readonly coversService: CoversService,
    private readonly syncReportPostgresService: SyncReportPostgresService,
    private readonly notificationService: NotificationsService,
    private readonly eventEmitter: EventEmitter2,
    private readonly couchService: CouchService,
    private readonly taskQueueService: InMemoryTaskQueueService,
    private readonly appConfig: AppConfigService,
  ) {}

  onModuleInit() {
    this.taskQueueService.createQueue({
      name: WRITE_QUEUE_NAME,
      maxConcurrent: Number.POSITIVE_INFINITY,
    })
  }

  /**
   * Two library syncs of one user that write at the same time each create the
   * documents they do not find, so the library syncs of a user write one after
   * the other. Reading the source stays outside: a library sync that waits
   * before it reads can outlive the credentials of its request.
   *
   * `write` must settle only when all its steps are done. This is why a sync
   * lets all its parallel steps settle before it fails, and never uses
   * `Promise.all`.
   */
  private writeOneUserAtATime<Written>(
    email: string,
    write: () => Promise<Written>,
  ) {
    const startWriting = () => from(write())

    return lastValueFrom(
      this.taskQueueService.enqueue(WRITE_QUEUE_NAME, startWriting, {
        sequentialKey: email,
      }),
    )
  }

  async sync({
    dataSourceId,
    providerCredentials,
    user,
  }: {
    dataSourceId: string
    providerCredentials: SourceApiCredentials<SourceType>
    user: AuthUser
  }) {
    const { email } = user
    const db = await this.couchService.createNanoInstanceForUser({ email })
    const syncReport = new SyncReport(dataSourceId, email)
    let parsedSourceCredentials = providerCredentials

    this.logger.log(`started sync for ${dataSourceId} with user ${email}`)

    const refreshBookMetadata = async ({ bookId }: { bookId: string }) => {
      this.logger.log(`refreshBookMetadata request for ${bookId}`)

      syncReport.fetchBookMetadata(bookId)

      this.eventEmitter.emit(
        Events.BOOKS_METADATA_REFRESH,
        new BooksMetadataRefreshEvent({
          bookId,
          providerCredentials: parsedSourceCredentials,
          email,
        }),
      )
    }

    try {
      const librarySync = await findOne(
        "datasource",
        { selector: { _id: dataSourceId } },
        { db },
      )

      if (!librarySync) {
        throw new Error(
          `Library sync ${dataSourceId} is not in the user's database`,
        )
      }

      const { type } = librarySync
      parsedSourceCredentials = parseSourceApiCredentials(
        type,
        providerCredentials,
      )

      // we create the date now on purpose so that if something change on the library sync
      // during the process (which can take time), user will not be misled to believe its
      // latest changes have been synced
      const lastSyncedAt = Date.now()
      const sourcePlugin = getPlugin(type)
      if (!sourcePlugin?.sync) {
        throw new Error("plugin does not support sync")
      }
      const plugin = withSourceErrorCodes(type, sourcePlugin)

      const syncOptions = {
        dataSourceId,
        userName: email,
        providerCredentials: parsedSourceCredentials,
        sourceType: type,
        librarySync,
        db,
        syncReport,
      }

      const ctx = {
        ...syncOptions,
        userNameHex: emailToNameHex(email),
        email,
        plugin,
        refreshBookMetadata,
      }

      const applyTags = <T extends SynchronizeAbleItem>(item: T): T => ({
        ...item,
        tags: librarySync.tags,
        items: item.items?.map(applyTags),
      })

      const synchronizeAbleLibrarySync = await plugin.sync(syncOptions)
      const synchronizeAbleLibrarySyncWithTags: SynchronizeAbleLibrarySync = {
        ...synchronizeAbleLibrarySync,
        items: synchronizeAbleLibrarySync.items.map(applyTags),
      }

      this.logger.log(
        `Execute sync process with ${plugin.type} plugin for ${synchronizeAbleLibrarySyncWithTags.items.length} items`,
      )

      const writeLibrary = () =>
        synchronizeFromLibrarySync(
          synchronizeAbleLibrarySyncWithTags,
          ctx,
          this.coversService,
          {
            maxConcurrentItems:
              this.appConfig.LIBRARY_SYNC_MAX_CONCURRENT_ITEMS,
          },
        )
      const shelfIdsToRefresh = await this.writeOneUserAtATime(
        email,
        writeLibrary,
      )

      for (const shelfId of shelfIdsToRefresh) {
        this.eventEmitter.emit(
          Events.SHELF_METADATA_REFRESH,
          new ShelfMetadataRefreshEvent({
            shelfId,
            providerCredentials: parsedSourceCredentials,
            soft: true,
            email,
          }),
        )
      }

      this.logger.log(`Update the library sync with its sync success flag`)

      await atomicUpdate(db, "datasource", dataSourceId, (old) => ({
        ...old,
        lastSyncedAt,
        lastSyncErrorCode: null,
        syncStatus: null,
      }))

      this.logger.log(`sync for ${dataSourceId} completed successfully`)
    } catch (e) {
      const lastSyncErrorCode = toSyncErrorCode(e)
      const isUnexpectedFailure =
        lastSyncErrorCode === ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL

      if (isUnexpectedFailure) {
        Sentry.captureException(e, { tags: { dataSourceId } })
      }

      syncReport.fail(lastSyncErrorCode)

      try {
        await atomicUpdate(db, "datasource", dataSourceId, (old) => ({
          ...old,
          lastSyncErrorCode,
          syncStatus: null,
        }))
      } catch (error) {
        this.logger.error(
          `Unable to record the failure on library sync ${dataSourceId}`,
          error,
        )
      }

      throw e
    } finally {
      syncReport.end()

      const syncReportData = syncReport.prepare()

      await this.syncReportPostgresService.save(syncReportData)
      await this.notificationService.sendSyncFinishedNotification({
        userId: user.userId,
        dataSourceId,
        state: syncReportData.state,
      })
    }
  }
}
