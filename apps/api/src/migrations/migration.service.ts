import {
  type ShelfDocType,
  getShelfCoverKey,
  parseLegacyResourceIdForMigration,
  sum,
  type SettingsConnectorDocType,
  type SettingsDocType,
} from "@oboku/shared"
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { Repository } from "typeorm"
import type createNano from "nano"
import { RefreshTokenPostgresEntity } from "../features/postgres/entities.js"
import { CouchService } from "../couch/couch.service.js"
import { findAll, isCouchNotFound, retryFn } from "../couch/dbHelpers.js"
import { hasUrlScheme } from "../http/url.js"
import { mapUserDatabases } from "../couch/mapUserDatabases.js"
import { CoversService } from "../covers/covers.service.js"
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3"
import fs from "node:fs"
import path from "node:path"
import type {
  BookListsMigrationResponseDto,
  ShelfCoverKeysMigrationResponseDto,
  ConnectorUrlSchemesMigrationResponseDto,
  KoofrDirectivesMigrationResponseDto,
  RefreshTokenCreatedAtResetResponseDto,
  ResourceIdMigrationResponseDto,
  WebdavConnectorsMigrationResponseDto,
} from "./migration.dto.js"
import { migrateBookLists } from "./bookLists.js"
import { migrateDropboxLibrarySyncs } from "./dropboxLibrarySyncs.js"
import { migrateKoofrDirectives } from "./koofrDirectives.js"
import { migrateWebdavLibrarySyncs } from "./webdavLibrarySyncs.js"

const logger = new Logger("MigrationService")

const sumResourceIdUpdates = (
  updatesPerUser: readonly {
    linksUpdated: number
    shelvesUpdated: number
  }[],
): ResourceIdMigrationResponseDto => ({
  usersMigrated: updatesPerUser.filter(
    (updates) => updates.linksUpdated + updates.shelvesUpdated > 0,
  ).length,
  linksUpdated: sum(updatesPerUser.map((updates) => updates.linksUpdated)),
  collectionsUpdated: sum(
    updatesPerUser.map((updates) => updates.shelvesUpdated),
  ),
})

const getHttpsUrlIfSchemeless = (connector: SettingsConnectorDocType) => {
  const isWebdavOrSynologyDrive =
    connector.type === "webdav" || connector.type === "synology-drive"

  if (!isWebdavOrSynologyDrive) return undefined

  const url = connector.url.trim()
  const isSchemeless = url !== "" && !hasUrlScheme(url)

  return isSchemeless ? `https://${url}` : undefined
}

const needsHttpsScheme = (connector: SettingsConnectorDocType) =>
  getHttpsUrlIfSchemeless(connector) !== undefined

const addHttpsToSchemelessConnectorUrls = async (
  userDb: createNano.DocumentScope<SettingsDocType>,
) => {
  const settings = await userDb
    .get("settings")
    .catch(function readMissingSettingsAsNull(error: unknown) {
      if (isCouchNotFound(error)) return null
      throw error
    })

  if (!settings) return 0

  const connectors = settings.connectors ?? []
  const updatedConnectorsCount = connectors.filter(needsHttpsScheme).length

  if (updatedConnectorsCount === 0) return 0

  const migratedConnectors = connectors.map(function addHttpsScheme(connector) {
    const httpsUrl = getHttpsUrlIfSchemeless(connector)

    return httpsUrl === undefined ? connector : { ...connector, url: httpsUrl }
  })

  await userDb.insert({ ...settings, connectors: migratedConnectors })

  return updatedConnectorsCount
}

type WebdavConnectorLegacy = {
  id?: string
  url: string
  username: string
  passwordAsSecretId: string
}

type SettingsDoc = {
  _id: string
  _rev?: string
  connectors?: Array<{
    id: string
    type: string
    url?: string
    username?: string
    passwordAsSecretId?: string
  }>
  webdavConnectors?: WebdavConnectorLegacy[]
  [key: string]: unknown
}

type LinkDoc = {
  _id: string
  _rev?: string
  type?: string
  resourceId?: string
  data?: Record<string, unknown> | string | null
  modifiedAt?: string | null
  [key: string]: unknown
}

type ShelfDoc = {
  _id: string
  _rev?: string
  linkType?: string
  linkResourceId?: string
  linkData?: Record<string, unknown> | string | null
  modifiedAt?: string | null
  [key: string]: unknown
}

/**
 * Snapshot parser for the legacy WebDAV resource-id formats this migration is
 * responsible for rewriting.
 *
 * This intentionally does not rely on shared runtime helpers because a data
 * migration should keep working the same way in the future, even if normal app
 * parsing logic evolves again.
 *
 * Accepted inputs:
 * - `webdav://{encoded filePath}` (current canonical format)
 * - `webdav://_:{encoded filePath}` (dummy-host legacy format)
 * - `webdav://host:{encoded filePath}` (host-based legacy format)
 */
const extractFilePathFromWebdavResourceIdForMigration = (
  resourceId: string,
) => {
  if (!resourceId.startsWith("webdav://")) {
    return null
  }

  const withoutPrefix = resourceId.substring("webdav://".length)
  const encodedFilePath = withoutPrefix.includes(":")
    ? withoutPrefix.substring(withoutPrefix.lastIndexOf(":") + 1)
    : withoutPrefix

  try {
    return decodeURIComponent(encodedFilePath)
  } catch {
    return null
  }
}

/**
 * Snapshot canonical formatter for the WebDAV ids produced by this migration.
 *
 * Target format:
 * - `webdav://{encoded filePath}`
 */
const generateCanonicalWebdavResourceIdForMigration = (filePath: string) =>
  `webdav://${encodeURIComponent(filePath)}`

const toCanonicalWebdavResourceId = (resourceId: string) => {
  const filePath = extractFilePathFromWebdavResourceIdForMigration(resourceId)

  if (!filePath) {
    return null
  }

  return generateCanonicalWebdavResourceIdForMigration(filePath)
}

/**
 * Older CouchDB installs may store `data` / `linkData` as a JSON-encoded
 * string rather than an object. This normalises either representation into
 * a plain object (or null) so the migration can safely spread it.
 */
function normalizeDataField(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) return null
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value)
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        !Array.isArray(parsed)
      ) {
        // Validated as a plain object originating from legacy JSON-string storage
        return parsed as Record<string, unknown>
      }
    } catch {
      // Malformed JSON – treat as absent
    }
    return null
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    // Already an object; safe to treat as record after the runtime checks above
    return value as Record<string, unknown>
  }
  return null
}

/**
 * Returns the data of a link or shelf with the identity fields of its
 * legacy `resourceId` / `linkResourceId` merged in, or null when the type
 * encodes none, so the document is left untouched.
 */
function mergeLegacyResourceIdIntoData(
  type: string,
  resourceId: string,
  data: unknown,
): Record<string, unknown> | null {
  const identityFields = parseLegacyResourceIdForMigration(type, resourceId)

  if (!identityFields) return null

  return { ...normalizeDataField(data), ...identityFields }
}

/**
 * Single home for all admin-triggered data and storage migrations.
 *
 * Each migration is idempotent and can be re-run safely. Migrations are
 * exposed via admin endpoints and are intended to be run during deployments
 * when their corresponding runtime change ships. `migrateConnectorUrlSchemes`
 * and `migrateKoofrDirectives` also run at every start.
 * `migrateDropboxLibrarySyncs` and `migrateWebdavLibrarySyncs` run only at
 * start.
 */
@Injectable()
export class MigrationService implements OnApplicationBootstrap {
  constructor(
    private readonly couchService: CouchService,
    private readonly coversService: CoversService,
    @InjectRepository(RefreshTokenPostgresEntity)
    private readonly refreshTokenRepository: Repository<RefreshTokenPostgresEntity>,
  ) {}

  /**
   * Older app versions can still save a connector URL without a scheme, the
   * directives of a Koofr library sync in `data_v2`, the folder of a Dropbox
   * library sync in `data_v2.folderId`, and the directory of a WebDAV library
   * sync in `data_v2.directory`, so the API migrates them at every start.
   */
  onApplicationBootstrap() {
    this.migrateConnectorUrlSchemes().catch(
      this.logConnectorUrlSchemesStartupFailure,
    )
    this.migrateKoofrDirectives().catch(this.logKoofrDirectivesStartupFailure)
    this.migrateDropboxLibrarySyncs().catch(
      this.logDropboxLibrarySyncsStartupFailure,
    )
    this.migrateWebdavLibrarySyncs().catch(
      this.logWebdavLibrarySyncsStartupFailure,
    )
  }

  private logConnectorUrlSchemesStartupFailure = (error: unknown) => {
    logger.error("Unable to add https:// to connector URLs at startup", error)
  }

  private logKoofrDirectivesStartupFailure = (error: unknown) => {
    logger.error("Unable to move the Koofr directives at startup", error)
  }

  private logDropboxLibrarySyncsStartupFailure = (error: unknown) => {
    logger.error("Unable to move the Dropbox folders at startup", error)
  }

  private logWebdavLibrarySyncsStartupFailure = (error: unknown) => {
    logger.error("Unable to move the WebDAV directories at startup", error)
  }

  async resetRefreshTokenCreatedAt(): Promise<RefreshTokenCreatedAtResetResponseDto> {
    /**
     * Migration: reset `created_at` to now for every refresh token row.
     *
     * Why this exists:
     * - The previous refresh-token model never expired a token by `created_at`.
     *   It pruned by `last_used_at` inactivity (2-year retention) and reused a
     *   single row per installation, so `created_at` is the session's original
     *   creation date and is frequently older than the new 6-month per-token cap.
     * - The new rotation model treats `created_at` as the per-token expiry
     *   anchor. Without this reset, every active session whose row predates the
     *   cap would be rejected on its next refresh and forced to log in again.
     *
     * What it does:
     * - Sets `created_at = now()` on every existing refresh token row, giving
     *   each currently-retained session a fresh full-length window from deploy.
     *
     * IMPORTANT — run exactly once, at the deploy that ships the new rotation
     * model. Unlike the other migrations here it is NOT safe to re-run: each run
     * pushes the expiry anchor forward by another full TTL, indefinitely
     * extending every token.
     */
    const result = await this.refreshTokenRepository
      .createQueryBuilder()
      .update(RefreshTokenPostgresEntity)
      .set({ created_at: () => "now()" })
      .execute()

    const updated = result.affected ?? 0

    logger.log(`Reset created_at on ${updated} refresh token(s)`)

    return { updated }
  }

  async migrateWebdavConnectorsToConnectors(): Promise<WebdavConnectorsMigrationResponseDto> {
    /**
     * Migration: `settings.webdavConnectors` -> `settings.connectors`
     *
     * Why this exists:
     * - Older app versions stored WebDAV connectors in a dedicated legacy field
     *   named `webdavConnectors`.
     * - Newer code reads connectors from the unified `connectors` array instead.
     *
     * Exactly what this migration rewrites:
     * - Reads the `settings` document in each user database.
     * - Takes every item from `settings.webdavConnectors`.
     * - Copies it into `settings.connectors` as a connector with `type: "webdav"`.
     * - Removes the legacy `settings.webdavConnectors` field from the saved doc.
     *
     * What it preserves:
     * - The existing connector `id`.
     * - `url`
     * - `username`
     * - `passwordAsSecretId`
     *
     * Why preserving the id matters:
     * - Library syncs and book files reference connectors by id.
     * - Reusing the same id means existing library sync and book file references continue
     *   to point to the migrated connector after the rewrite.
     *
     * Explicit skip / no-op behavior:
     * - If a user has no `settings` doc, that user is skipped.
     * - If `webdavConnectors` is missing or empty, that user is skipped.
     * - If a legacy connector has no `id`, it is skipped because existing docs
     *   cannot safely refer back to it.
     * - If a connector id already exists in `settings.connectors`, that legacy
     *   connector is skipped so the migration can be re-run safely.
     *
     * Idempotency:
     * - Safe to run more than once.
     * - Re-running will not duplicate connectors already copied into
     *   `settings.connectors`.
     */
    const db = await this.couchService.createAdminNanoInstance()

    logger.log("Migrating webdavConnectors to connectors")

    const connectorsCreatedPerUser = await mapUserDatabases(
      db,
      async function migrateUserWebdavConnectors(
        { dbName: userDbName, email },
        progress,
      ) {
        const userDbInstance = db.use<SettingsDoc>(userDbName)

        // Step 2: Load the user's settings document (skip if missing)
        let settings: SettingsDoc
        try {
          settings = await userDbInstance.get("settings")
        } catch (err: unknown) {
          if (isCouchNotFound(err)) {
            logger.log(`${progress} ${email}: skipped (no settings doc)`)
            return 0
          }
          throw err
        }

        // Step 3: Skip users that have nothing to migrate
        const webdavConnectors = settings.webdavConnectors
        if (
          !webdavConnectors ||
          !Array.isArray(webdavConnectors) ||
          webdavConnectors.length === 0
        ) {
          logger.log(`${progress} ${email}: skipped (no webdavConnectors)`)
          return 0
        }

        // Step 4: Build new connector entries from webdavConnectors that have an id (skip
        // entries without id—they can't be linked from library syncs/books). Reuse the same ID
        // so existing references keep working. Skip any webdav entry whose ID already exists
        // in connectors (idempotent re-run).
        const existingConnectorIds = new Set(
          (settings.connectors ?? []).map((c) => c.id),
        )

        const newConnectors = webdavConnectors
          .filter((w): w is WebdavConnectorLegacy & { id: string } => {
            if (!w.id) {
              logger.warn(
                `${progress} ${email}: skipping webdav connector without id (url: ${w.url})`,
              )
              return false
            }
            return !existingConnectorIds.has(w.id)
          })
          .map((w) => ({
            id: w.id,
            type: "webdav" as const,
            url: w.url,
            username: w.username,
            passwordAsSecretId: w.passwordAsSecretId,
          }))

        if (newConnectors.length === 0) {
          logger.log(
            `${progress} ${email}: skipped (all webdavConnectors already migrated)`,
          )
          return 0
        }

        // Step 5: Merge new connectors into settings and remove deprecated webdavConnectors
        const updated: SettingsDoc = {
          ...settings,
          connectors: [...(settings.connectors ?? []), ...newConnectors],
        }
        delete updated.webdavConnectors

        // Step 6: Write back in a single update (CouchDB update via insert with _rev)
        await userDbInstance.insert(updated)
        logger.log(
          `${progress} ${email}: migrated ${newConnectors.length} webdav connector(s)`,
        )

        return newConnectors.length
      },
    )
    const usersMigrated = connectorsCreatedPerUser.filter(
      (count) => count > 0,
    ).length
    const connectorsCreated = sum(connectorsCreatedPerUser)

    logger.log(
      `Migrated webdavConnectors to connectors: ${usersMigrated} users, ${connectorsCreated} connectors created`,
    )

    return { usersMigrated, connectorsCreated }
  }

  /**
   * Prefixes `https://` to every WebDAV and Synology Drive connector URL saved
   * without a scheme, such as `nas.local:5005/dav`, on which every request fails.
   */
  async migrateConnectorUrlSchemes(): Promise<ConnectorUrlSchemesMigrationResponseDto> {
    const db = await this.couchService.createAdminNanoInstance()

    logger.log("Adding https:// to connector URLs without a scheme")

    const connectorsUpdatedPerUser = await mapUserDatabases(
      db,
      async function addHttpsToUserConnectorUrls({ dbName, email }, progress) {
        const userConnectorsUpdated = await retryFn(
          function addHttpsToSchemelessUserConnectorUrls() {
            return addHttpsToSchemelessConnectorUrls(
              db.use<SettingsDocType>(dbName),
            )
          },
        )

        if (userConnectorsUpdated > 0) {
          logger.log(
            `${progress} ${email}: added https:// to ${userConnectorsUpdated} connector URL(s)`,
          )
        }

        return userConnectorsUpdated
      },
    )
    const usersMigrated = connectorsUpdatedPerUser.filter(
      (count) => count > 0,
    ).length
    const connectorsUpdated = sum(connectorsUpdatedPerUser)

    logger.log(
      `Added https:// to connector URLs: ${usersMigrated} users, ${connectorsUpdated} connectors updated`,
    )

    return { usersMigrated, connectorsUpdated }
  }

  async migrateKoofrDirectives(): Promise<KoofrDirectivesMigrationResponseDto> {
    return migrateKoofrDirectives(
      await this.couchService.createAdminNanoInstance(),
    )
  }

  async migrateBookLists(): Promise<BookListsMigrationResponseDto> {
    return migrateBookLists(await this.couchService.createAdminNanoInstance())
  }

  async migrateDropboxLibrarySyncs() {
    return migrateDropboxLibrarySyncs(
      await this.couchService.createAdminNanoInstance(),
    )
  }

  async migrateWebdavLibrarySyncs() {
    return migrateWebdavLibrarySyncs(
      await this.couchService.createAdminNanoInstance(),
    )
  }

  async migrateWebdavResourceIds(): Promise<ResourceIdMigrationResponseDto> {
    /**
     * Migration: legacy WebDAV `resourceId` / `linkResourceId` -> canonical WebDAV ID format
     *
     * Why this exists:
     * - Older WebDAV documents stored resource ids using a host-based format.
     * - Newer WebDAV code generates canonical ids in the `webdav://{encoded path}`
     *   format.
     * - Once the app stops supporting the legacy format at runtime, stored docs
     *   must be rewritten ahead of time.
     *
     * Exactly what this migration rewrites:
     * - For `link` documents where `type === "webdav"`:
     *   `resourceId`
     * - For `obokucollection` documents where `linkType === "webdav"`:
     *   `linkResourceId`
     *
     * How each value is transformed:
     * - Parse the existing WebDAV resource id with `explodeWebdavResourceId()`.
     * - Extract the file/folder path (`filePath`).
     * - Rebuild the value with `generateWebdavResourceId({ filePath })`.
     * - Save the document back with the canonical id.
     *
     * Important scope note:
     * - This migration only rewrites WebDAV ids.
     * - It does not touch connector definitions, secrets, library sync connector ids,
     *   book ids, or non-WebDAV links/shelves.
     *
     * Explicit skip / no-op behavior:
     * - Non-WebDAV docs are never selected.
     * - If a selected doc has no string id field, it is skipped.
     * - If the id cannot be parsed as a WebDAV resource id, it is skipped.
     * - If the parsed id is already in canonical form, it is skipped.
     *
     * Idempotency:
     * - Safe to run more than once.
     * - Once a doc has the canonical WebDAV id, future runs leave it unchanged.
     *
     * Intended lifecycle:
     * - Run from the admin UI before removing legacy WebDAV id compatibility
     *   from the runtime code.
     * - After all relevant environments have been migrated, the old-format
     *   handling can be removed with much lower risk.
     */
    const db = await this.couchService.createAdminNanoInstance()

    logger.log("Migrating legacy WebDAV resource IDs")

    const updatesPerUser = await mapUserDatabases(
      db,
      async function migrateUserWebdavResourceIds(
        { dbName: userDbName, email },
        progress,
      ) {
        const userDbInstance = db.use<LinkDoc | ShelfDoc>(userDbName)
        const docsToUpdate: (LinkDoc | ShelfDoc)[] = []
        let userLinksUpdated = 0
        let userShelvesUpdated = 0

        const links = await findAll(userDbInstance, {
          selector: {
            rx_model: "link",
            type: "webdav",
            resourceId: { $exists: true },
          },
        })

        for (const link of links) {
          if (typeof link.resourceId !== "string") {
            continue
          }

          const canonicalResourceId = toCanonicalWebdavResourceId(
            link.resourceId,
          )

          if (!canonicalResourceId || canonicalResourceId === link.resourceId) {
            continue
          }

          docsToUpdate.push({
            ...link,
            resourceId: canonicalResourceId,
          })
          userLinksUpdated += 1
        }

        const shelves = await findAll(userDbInstance, {
          selector: {
            rx_model: "obokucollection",
            linkType: "webdav",
            linkResourceId: { $exists: true },
          },
        })

        for (const shelf of shelves) {
          if (typeof shelf.linkResourceId !== "string") {
            continue
          }

          const canonicalResourceId = toCanonicalWebdavResourceId(
            shelf.linkResourceId,
          )

          if (
            !canonicalResourceId ||
            canonicalResourceId === shelf.linkResourceId
          ) {
            continue
          }

          docsToUpdate.push({
            ...shelf,
            linkResourceId: canonicalResourceId,
          })
          userShelvesUpdated += 1
        }

        if (docsToUpdate.length > 0) {
          await userDbInstance.bulk({ docs: docsToUpdate })
          logger.log(
            `${progress} ${email}: ${userLinksUpdated} links, ${userShelvesUpdated} shelves`,
          )
        } else {
          logger.log(`${progress} ${email}: skipped (nothing to migrate)`)
        }

        return {
          linksUpdated: userLinksUpdated,
          shelvesUpdated: userShelvesUpdated,
        }
      },
    )
    const { usersMigrated, linksUpdated, collectionsUpdated } =
      sumResourceIdUpdates(updatesPerUser)

    logger.log(
      `Migrated legacy WebDAV resource IDs: ${usersMigrated} users, ${linksUpdated} links, ${collectionsUpdated} shelves`,
    )

    return { usersMigrated, linksUpdated, collectionsUpdated }
  }

  async migrateResourceIdToLinkData(): Promise<ResourceIdMigrationResponseDto> {
    /**
     * Migration: `resourceId` -> `data` identity fields on links,
     *            `linkResourceId` -> `linkData` identity fields on shelves.
     *
     * Why this exists:
     * - Previously, each link encoded its source-specific identity (fileId,
     *   filePath, url) into a single `resourceId` string using a prefix scheme
     *   (e.g. "drive-{fileId}", "webdav://{encodedPath}").
     * - The code now stores identity fields directly in `link.data` (e.g.
     *   `data.fileId`, `data.filePath`) and queries by those fields.
     * - Shelves had the same pattern with `linkResourceId`.
     *
     * Exactly what this migration rewrites:
     * - For every `link` document: parses `resourceId` per `type`, merges the
     *   extracted identity field into `data`, removes `resourceId`.
     * - For every `obokucollection` document: parses `linkResourceId` per
     *   `linkType`, merges into `linkData`, removes `linkResourceId`.
     *
     * Idempotency:
     * - Safe to run more than once.
     * - Documents without `resourceId` / `linkResourceId` are skipped.
     * - Documents that already have the identity field in `data` / `linkData`
     *   are skipped (the extracted value would match what's already there).
     */
    const db = await this.couchService.createAdminNanoInstance()

    logger.log("Migrating resourceId to link data")

    const updatesPerUser = await mapUserDatabases(
      db,
      async function migrateUserResourceIdToLinkData(
        { dbName: userDbName, email },
        progress,
      ) {
        const userDb = db.use<LinkDoc | ShelfDoc>(userDbName)
        const docsToUpdate: (LinkDoc | ShelfDoc)[] = []
        let userLinksUpdated = 0
        let userShelvesUpdated = 0

        const links = await findAll(userDb, {
          selector: { rx_model: "link", resourceId: { $exists: true } },
        })

        for (const link of links) {
          if (typeof link.resourceId !== "string") {
            continue
          }

          const newData = mergeLegacyResourceIdIntoData(
            String(link.type ?? ""),
            link.resourceId,
            link.data,
          )

          if (!newData) continue

          const { resourceId: _, ...rest } = link

          docsToUpdate.push({
            ...rest,
            data: newData,
          })
          userLinksUpdated += 1
        }

        const shelves = await findAll(userDb, {
          selector: {
            rx_model: "obokucollection",
            linkResourceId: { $exists: true },
          },
        })

        for (const shelf of shelves) {
          if (typeof shelf.linkResourceId !== "string") {
            continue
          }

          const newLinkData = mergeLegacyResourceIdIntoData(
            String(shelf.linkType ?? ""),
            shelf.linkResourceId,
            shelf.linkData,
          )

          if (!newLinkData) continue

          const { linkResourceId: _, ...rest } = shelf

          docsToUpdate.push({
            ...rest,
            linkData: newLinkData,
          })
          userShelvesUpdated += 1
        }

        if (docsToUpdate.length > 0) {
          await userDb.bulk({ docs: docsToUpdate })
          logger.log(
            `${progress} ${email}: ${userLinksUpdated} links, ${userShelvesUpdated} shelves`,
          )
        } else {
          logger.log(`${progress} ${email}: skipped (nothing to migrate)`)
        }

        return {
          linksUpdated: userLinksUpdated,
          shelvesUpdated: userShelvesUpdated,
        }
      },
    )
    const { usersMigrated, linksUpdated, collectionsUpdated } =
      sumResourceIdUpdates(updatesPerUser)

    logger.log(
      `Migrated resourceId to link data: ${usersMigrated} users, ${linksUpdated} links, ${collectionsUpdated} shelves`,
    )

    return { usersMigrated, linksUpdated, collectionsUpdated }
  }

  async migrateLegacyShelfCoverKeys(): Promise<ShelfCoverKeysMigrationResponseDto> {
    /**
     * Migration: legacy shelf cover keys -> per-user-scoped shelf
     * cover keys.
     *
     * Why this exists:
     * - Older versions stored shelf covers under `collection-${id}.webp`
     *   with no per-user scoping.
     * - The runtime now constructs `collection-${userNameHex}-${id}.webp` so
     *   that authorization is enforced by storage layout (only the owning
     *   user's JWT can ever resolve their shelf covers).
     * - Without this migration, every existing shelf cover becomes a
     *   dangling file and users see placeholders until each shelf's
     *   metadata is refreshed.
     *
     * Exactly what this migration rewrites:
     * - For each user database, lists every `obokucollection` document and,
     *   for each one, attempts to rename
     *   `collection-${id}.webp` -> `collection-${userNameHex}-${id}.webp`.
     *
     * Idempotency:
     * - Safe to run more than once. The rename is a no-op when the source
     *   is missing or the destination already exists.
     *
     * Scope:
     * - Runs against the active covers backend (`fs` or `s3`). For S3,
     *   "rename" is implemented as `CopyObject` + `DeleteObject`, which is
     *   not atomic but is idempotent under repeated runs because the
     *   destination check guards against re-copying.
     */
    const appConfig = this.coversService.appConfig
    const storageStrategy = appConfig.COVERS_STORAGE_STRATEGY

    logger.log(
      `Starting legacy shelf cover key migration (storage strategy: ${storageStrategy})`,
    )

    const db = await this.couchService.createAdminNanoInstance()

    // Build a single rename function so the per-shelf loop below is
    // identical regardless of storage backend.
    const renameLegacyCover =
      storageStrategy === "s3"
        ? this.buildS3LegacyCoverRenamer()
        : this.buildFsLegacyCoverRenamer()

    const renamesPerUser = await mapUserDatabases(
      db,
      async function renameUserLegacyCovers(userDb, progress) {
        const userDbInstance = db.use<Pick<ShelfDocType, "_id">>(userDb.dbName)

        const shelves = await findAll(userDbInstance, {
          selector: { rx_model: "obokucollection" },
          fields: ["_id"],
        })

        let userRenamed = 0
        let userSkippedDestinationExists = 0
        let userSkippedSourceMissing = 0

        for (const shelf of shelves) {
          const oldKey = `collection-${shelf._id}`
          const newKey = getShelfCoverKey(userDb.userNameHex, shelf._id)

          const result = await renameLegacyCover(oldKey, newKey)

          if (result === "renamed") {
            userRenamed++
          } else if (result === "destination-exists") {
            userSkippedDestinationExists++
          } else {
            userSkippedSourceMissing++
          }
        }

        logger.log(
          `${progress} ${userDb.email}: ${shelves.length} shelves, renamed=${userRenamed}, destinationExists=${userSkippedDestinationExists}, sourceMissing=${userSkippedSourceMissing}`,
        )

        return {
          renamed: userRenamed,
          skippedDestinationExists: userSkippedDestinationExists,
          skippedSourceMissing: userSkippedSourceMissing,
        }
      },
    )
    const renamed = sum(renamesPerUser.map((user) => user.renamed))
    const skippedDestinationExists = sum(
      renamesPerUser.map((user) => user.skippedDestinationExists),
    )
    const skippedSourceMissing = sum(
      renamesPerUser.map((user) => user.skippedSourceMissing),
    )

    logger.log(
      `Legacy shelf cover key migration done: storage=${storageStrategy}, users=${renamesPerUser.length}, renamed=${renamed}, destinationExists=${skippedDestinationExists}, sourceMissing=${skippedSourceMissing}`,
    )

    return {
      storageStrategy,
      ranOnUsers: renamesPerUser.length,
      renamed,
      skippedDestinationExists,
      skippedSourceMissing,
    }
  }

  /**
   * Idempotent rename of a legacy cover file on disk. Used solely by the
   * legacy shelf-cover-key migration; lives here (rather than on
   * `CoversFsService` / `CoversService`) because no other code path needs
   * to rename covers in normal operation.
   *
   * Couples to the same on-disk layout assumed by `CoversFsService`: each
   * cover is stored as `${key}.webp` directly under `getStorageLocation()`.
   */
  private buildFsLegacyCoverRenamer(): (
    oldKey: string,
    newKey: string,
  ) => Promise<"renamed" | "source-missing" | "destination-exists"> {
    const coversDir = this.coversService.getStorageLocation()

    return async (oldKey, newKey) => {
      if (oldKey === newKey) return "destination-exists"

      const oldPath = path.join(coversDir, `${oldKey}.webp`)
      const newPath = path.join(coversDir, `${newKey}.webp`)

      try {
        await fs.promises.access(oldPath)
      } catch {
        return "source-missing"
      }

      try {
        await fs.promises.access(newPath)
        return "destination-exists"
      } catch {
        // destination doesn't exist, proceed with rename
      }

      await fs.promises.rename(oldPath, newPath)
      return "renamed"
    }
  }

  /**
   * Idempotent rename of a legacy cover object in S3 via `CopyObject` +
   * `DeleteObject` (S3 has no native rename). Used solely by the legacy
   * shelf-cover-key migration; lives here for the same reason as the
   * FS variant — no other code path renames covers in normal operation.
   *
   * The S3 client is instantiated locally rather than borrowed from
   * `CoversS3Service` so this one-off migration does not leak its concerns
   * into the runtime covers API surface.
   */
  private buildS3LegacyCoverRenamer(): (
    oldKey: string,
    newKey: string,
  ) => Promise<"renamed" | "source-missing" | "destination-exists"> {
    const appConfig = this.coversService.appConfig
    const bucketName = appConfig.COVERS_BUCKET_NAME ?? ""
    const client = new S3Client({
      region: "us-east-1",
      credentials: {
        accessKeyId: appConfig.AWS_ACCESS_KEY_ID ?? "",
        secretAccessKey: appConfig.AWS_SECRET_ACCESS_KEY ?? "",
      },
    })

    const objectExists = async (key: string) => {
      try {
        await client.send(
          new HeadObjectCommand({ Bucket: bucketName, Key: key }),
        )
        return true
      } catch (e) {
        // Any 404 from S3 means the object isn't there for the purposes of
        // this idempotent migration; non-404 failures still bubble up.
        if (
          e instanceof S3ServiceException &&
          e.$metadata.httpStatusCode === 404
        ) {
          return false
        }
        throw e
      }
    }

    return async (oldKey, newKey) => {
      if (oldKey === newKey) return "destination-exists"

      // Check destination first to keep idempotency: if the new key already
      // exists, leave the legacy object alone and let cleanup reap it.
      if (await objectExists(newKey)) return "destination-exists"
      if (!(await objectExists(oldKey))) return "source-missing"

      await client.send(
        new CopyObjectCommand({
          Bucket: bucketName,
          // CopySource must be URI-encoded per the S3 API contract.
          CopySource: `${bucketName}/${encodeURIComponent(oldKey)}`,
          Key: newKey,
        }),
      )

      await client.send(
        new DeleteObjectCommand({ Bucket: bucketName, Key: oldKey }),
      )

      return "renamed"
    }
  }
}
