import { Injectable, Logger } from "@nestjs/common"
import { UserPostgresEntity } from "../features/postgres/entities.js"
import { UserPostgresService } from "../features/postgres/user-postgres.service.js"
import {
  CouchService,
  emailToNameHex,
  emailToUserDbName,
} from "../couch/couch.service.js"
import { deleteCouchUser, find } from "../couch/dbHelpers.js"
import { getBookCoverKey, getShelfCoverKey } from "@oboku/shared"
import { CoversService } from "../covers/covers.service.js"
import { NotificationPostgresService } from "../features/postgres/notification-postgres.service.js"
import { SyncReportPostgresService } from "../features/postgres/SyncReportPostgresService.js"
import { RefreshTokensService } from "../features/postgres/refreshTokens.service.js"
import { KoreaderSyncPostgresService } from "../features/postgres/koreader-sync-postgres.service.js"
import { KoreaderSyncConnectionPostgresService } from "../features/postgres/koreader-sync-connection-postgres.service.js"
import { OpdsServerPostgresService } from "../features/postgres/opds-server-postgres.service.js"
import { SourceConnectionPostgresService } from "../features/postgres/source-connection-postgres.service.js"
import { toStackWithCauses } from "../http/stackWithCauses.js"

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name)

  constructor(
    private userPostgresService: UserPostgresService,
    private couchService: CouchService,
    private coversService: CoversService,
    private notificationPostgresService: NotificationPostgresService,
    private syncReportPostgresService: SyncReportPostgresService,
    private refreshTokensService: RefreshTokensService,
    private koreaderSyncPostgresService: KoreaderSyncPostgresService,
    private koreaderSyncConnectionPostgresService: KoreaderSyncConnectionPostgresService,
    private opdsServerPostgresService: OpdsServerPostgresService,
    private sourceConnectionPostgresService: SourceConnectionPostgresService,
  ) {}

  async findUserByEmail(email: string) {
    return this.userPostgresService.findByEmail(email)
  }

  async findUserById(userId: number) {
    return this.userPostgresService.findById(userId)
  }

  async registerUser(user: Omit<UserPostgresEntity, "id" | "createdAt">) {
    return this.userPostgresService.create(user)
  }

  async saveUser(user: UserPostgresEntity) {
    return this.userPostgresService.save(user)
  }

  /**
   * Permanently deletes the user account and all associated data.
   *
   * **Order (no cross-store transaction):** read Couch for cover keys (best
   * effort) → `deleteCouchUser` → Postgres deletes, user row last. Cover
   * object deletion is fire-and-forget afterward.
   *
   * **Happy path:** When this method completes without throwing, Couch and
   * Postgres are both cleared for that account, so re-registration with the
   * same email is safe immediately. Only cover cleanup runs in the
   * background (slow, does not affect account identity).
   *
   * **Failure after Couch, before Postgres:** If a Postgres step throws after
   * Couch user/DB removal succeeds, the user row (and related Postgres data)
   * can remain while Couch is already gone. Recovery is manual and awkward:
   * e.g. the user might sign in again and auth flows may recreate Couch
   * while Postgres still reflects an existing account. Mitigations would be
   * product-specific (e.g. Postgres-first ordering with compensation if
   * Couch delete fails, or operational repair scripts)—not implemented here.
   */
  async deleteAccount({ userId, email }: { userId: number; email: string }) {
    const adminNano = await this.couchService.createAdminNanoInstance()
    const userNameHex = emailToNameHex(email)

    let coverKeys: string[] = []

    try {
      const userDb = adminNano.use(emailToUserDbName(email))

      const [books, shelves] = await Promise.all([
        find(userDb, "book", { fields: ["_id"] }),
        find(userDb, "obokucollection", { fields: ["_id"] }),
      ])

      coverKeys = [
        ...books.map((d) => getBookCoverKey(userNameHex, d._id)),
        ...shelves.map((d) => getShelfCoverKey(userNameHex, d._id)),
      ]
    } catch (error) {
      this.logger.warn(
        "Could not read CouchDB data for cover cleanup",
        toStackWithCauses(error),
      )
    }

    await deleteCouchUser(adminNano, email)

    await this.refreshTokensService.deleteByUserId(userId)
    await this.notificationPostgresService.deleteDeliveriesByUserId(userId)
    await this.syncReportPostgresService.deleteByUserName(email)
    await this.koreaderSyncPostgresService.deleteByUserId(userId)
    await this.koreaderSyncConnectionPostgresService.deleteByUserId(userId)
    await this.opdsServerPostgresService.deleteByUserId(userId)
    await this.sourceConnectionPostgresService.deleteByUserId(userId)
    await this.userPostgresService.deleteById(userId)

    if (coverKeys.length > 0) {
      this.deleteCoversInBackground(coverKeys)
    }
  }

  private deleteCoversInBackground(coverKeys: string[]) {
    const { logger } = this

    this.coversService
      .deleteCovers(coverKeys)
      .catch(function logCoverCleanupFailure(error: unknown) {
        logger.warn("Background cover cleanup failed", toStackWithCauses(error))
      })
  }
}
