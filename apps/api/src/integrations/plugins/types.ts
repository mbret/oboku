import {
  type ConnectableConnectorType,
  type LinkDataForSource,
  type LinkMetadata,
  type LibrarySyncDocTypeFor,
  type SourceType,
  type LinkDocType,
  type LinkDocTypeForSource,
  type LinkWithCredentials,
  type SettingsConnectorDocType,
  type SettingsConnectorType,
  type SourceApiCredentials,
  type SynchronizeAbleLibrarySync,
  type SynchronizeAbleItem,
} from "@oboku/shared"
import type { Type } from "@nestjs/common"
import type createNano from "nano"
import type { IncomingMessage } from "node:http"
import { SyncReport } from "../../library-sync/sync/SyncReport.js"
import type { ProxiedFile } from "../../quotas/proxied-download-quota.service.js"
import type { ErrorCodesByKind } from "./sourceErrorCodes.js"

/** Re-export from shared so sync item/library sync types are single source of truth. */
export type {
  SynchronizeAbleItem,
  SynchronizeAbleLibrarySync,
} from "@oboku/shared"

/** Sync context; generic so `providerCredentials` is the typed API credentials for the source. */
export type SyncContext<T extends SourceType = SourceType> = {
  userName: string
  dataSourceId: string
  /** Resolved at runtime (e.g. from secrets). Typed per source (WebdavApiCredentials, DriveApiCredentials, etc.). */
  providerCredentials: SourceApiCredentials<T>
  sourceType: T
  librarySync: LibrarySyncDocTypeFor<T>
  syncReport: SyncReport
  db: createNano.DocumentScope<unknown>
}

/**
 * A sync item's identity in a link's shape: its source `type` and the `data`
 * fields that identify its resource. Every field given must match, so `data`
 * holds the identity fields only. A shelf holds them as `linkType` and
 * `linkData`.
 *
 * Distributive over `T`, so each source's identity is checked against its
 * own link data. A mapped type rather than a conditional one, so code generic
 * in `T` can build one.
 */
export type LinkIdentity<T extends SourceType = SourceType> = {
  [K in T]: { type: K; data: Partial<LinkDataForSource<K>> }
}[T]

/** A sync item's identity, with whether the library sync's credentials reach its resource. */
export type SyncItemIdentity<T extends SourceType = SourceType> =
  LinkIdentity<T> & { isUsingSameSourceCredentials: boolean }

/** `undefined` when the item can match no stored resource. */
export type ToSyncItemIdentity<TSourceType extends SourceType = SourceType> = (
  item: SynchronizeAbleItem<TSourceType>,
  ctx: SyncContext<TSourceType>,
) => SyncItemIdentity<TSourceType> | undefined

/** The files of a sync's listing. */
export type SyncListing<TSourceType extends SourceType = SourceType> = {
  /** Every file the listing holds, those the sync ignores too. */
  files: ReadonlyArray<SynchronizeAbleItem<TSourceType>>
  /** The files the sync makes books of. */
  bookFiles: ReadonlyArray<SynchronizeAbleItem<TSourceType>>
}

/** A book file whose file moved, with the link data of the file it is now. */
export type MovedLink<TSourceType extends SourceType = SourceType> = {
  link: Extract<LinkDocType, { type: TSourceType }>
  linkData: LinkDataForSource<TSourceType>
}

/** Per-source params for getFolderMetadata / getFileMetadata. */
export type PluginMetadataParams<T extends SourceType = SourceType> = {
  link: LinkWithCredentials<T>
  providerCredentials: SourceApiCredentials<T>
  db?: createNano.DocumentScope<unknown>
}

/**
 * Sentinel a plugin MUST return from `getFileMetadata` when the
 * source has no usable "last modified" for this resource. Using a
 * `unique symbol` (instead of `string | undefined` or a string literal)
 * keeps the union from collapsing to `string`, so the consumer is
 * forced to narrow via `=== MODIFIED_AT_UNSUPPORTED` before the value
 * can flow into the persisted {@link LinkMetadata.modifiedAt} slot.
 */
export const MODIFIED_AT_UNSUPPORTED: unique symbol = Symbol(
  "oboku.modifiedAt.unsupported",
)

export type SourceModifiedAt = string | typeof MODIFIED_AT_UNSUPPORTED

/**
 * Source plugin, generic in the source type. Each method receives
 * strongly-typed params for that source (e.g. DRIVE plugin gets
 * LinkWithCredentials<"DRIVE"> and DriveApiCredentials).
 *
 * A member that requests the source rejects with a `RemoteRequestError` for
 * a failure of the source, and with a `NonPublicAddressError` for an address
 * that oboku refuses. `streamProxiedFile` also rejects with a
 * `BadRequestException`, which answers 400. Any other error is oboku's own
 * and answers 500.
 */
export type SourcePlugin<TSourceType extends SourceType = SourceType> = {
  type: TSourceType
  /** The code that `throwSourceError` gives each kind of `RemoteRequestError` from the source. */
  errorCodes: ErrorCodesByKind
  /**
   * The Nest module of the routes and services that only this source owns.
   * `IntegrationsModule` imports and exports it. `plugins.ts` loads this module,
   * so its code takes error codes from `sourceErrorCodes.ts` and never imports
   * `plugins.ts` or `throwSourceError.ts`.
   */
  integrationModule?: Type
  getFolderMetadata: (
    data: PluginMetadataParams<TSourceType>,
  ) => Promise<{ name?: string; modifiedAt?: string }>
  getFileMetadata: (data: PluginMetadataParams<TSourceType>) => Promise<{
    name?: string
    /** Source timestamp (ISO 8601 preferred) or {@link MODIFIED_AT_UNSUPPORTED}. */
    modifiedAt: SourceModifiedAt
    canDownload?: boolean
    contentType?: string
    /**
     * Restricted to {@link LinkMetadata}'s advertised fields on purpose:
     * source-specific identifiers like `isbn` / `googleVolumeId` are
     * NOT accepted here — they belong in the filename as oboku
     * directives (e.g. `[oboku~isbn~…]`), so the source
     * stays the single source of truth and we never persist a stale
     * duplicate.
     */
    bookMetadata?: Partial<Omit<LinkMetadata, "type">>
  }>
  download: (
    link: LinkDocTypeForSource<TSourceType>,
    providerCredentials: SourceApiCredentials<TSourceType>,
    db?: createNano.DocumentScope<unknown>,
  ) => Promise<{
    stream: NodeJS.ReadableStream | IncomingMessage
    /** The number of bytes `stream` yields, when the source's answer states it. */
    size?: number
  }>
  /** The identity of a file, under which the sync finds its book files. */
  toLinkIdentity: ToSyncItemIdentity<TSourceType>
  /** The identity of a folder, under which the sync finds its shelves. */
  toShelfIdentity: ToSyncItemIdentity<TSourceType>
  sync: (
    options: SyncContext<TSourceType>,
  ) => Promise<SynchronizeAbleLibrarySync<TSourceType>>
  /**
   * The book files whose file moved or was renamed since the last sync, each
   * with the link data of its file in `listing`. The sync points them at
   * their file before it syncs the books, so each keeps its book.
   *
   * A source that identifies a file by its path loses the book of a moved
   * file without it. A source whose identity survives a move, such as a file
   * id, or that cannot tell a moved file, uses `findNoMovedLinks`.
   */
  findMovedLinks: (
    listing: SyncListing<TSourceType>,
    ctx: SyncContext<TSourceType>,
  ) => Promise<ReadonlyArray<MovedLink<TSourceType>>>
  /**
   * Streams the file of `link` through oboku's server, with the headers that
   * describe it, for a server that refuses requests from the browser. The
   * stream fails past the size the source states, which could be less than
   * it sends.
   *
   * @throws a `BadRequestException` for a link whose file the API cannot
   * stream, or that needs `providerCredentials` and has none.
   */
  streamProxiedFile?: (params: {
    link: LinkDocTypeForSource<TSourceType>
    providerCredentials: { password: string } | undefined
    db: createNano.DocumentScope<unknown>
  }) => Promise<ProxiedFile>
}

export type ConnectorOfType<T extends SettingsConnectorType> = Extract<
  SettingsConnectorDocType,
  { type: T }
>

export type ConnectableConnectorPlugin<T extends ConnectableConnectorType> = {
  /** Signs in to the connector's server, as the app's connection test does. */
  signInToConnector: (params: {
    connector: ConnectorOfType<T>
    password: string
    signal: AbortSignal
  }) => Promise<void>
  streamConnectorFile: (params: {
    connector: ConnectorOfType<T>
    password: string
    link: LinkDocTypeForSource<T>
  }) => Promise<Omit<ProxiedFile, "headers">>
}
