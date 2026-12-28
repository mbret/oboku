import {
  itemIdentityFields,
  type LinkDataForSource,
  type SettingsConnectorType,
  type SourceType,
} from "@oboku/shared"
import type {
  LinkIdentity,
  SourcePlugin,
  SyncContext,
  SyncItemIdentity,
  ToSyncItemIdentity,
} from "./types.js"

/**
 * The identity of an item of a source without connectors. A library sync that
 * reaches a resource has credentials for it.
 */
const toSourceIdentity = <T extends SourceType>(
  identity: LinkIdentity<T>,
): SyncItemIdentity<T> => ({ ...identity, isUsingSameSourceCredentials: true })

/**
 * The identity of an item of a source whose links go through a connector,
 * which is part of their identity. Without a `connectorId` the item matches
 * nothing, and the library sync's credentials only reach the resources of its
 * own connector.
 *
 * Matching is strict on purpose:
 * - A library sync is a scope, not an owner: it covers what it can see.
 * - The same resource can be reachable through several library syncs or
 *   connectors, each with valid credentials.
 * - Connectors to the same normalized server URL are still different
 *   identities. "Same server" may serve other flows, but sync only reuses an
 *   exact match, which keeps it non-destructive.
 */
export const toConnectorIdentity = <T extends SettingsConnectorType>(
  ctx: Pick<SyncContext<SettingsConnectorType>, "librarySync">,
  identity: LinkIdentity<T>,
): SyncItemIdentity<T> | undefined => {
  const { connectorId } = identity.data

  if (!connectorId) return undefined

  const isUsingSameSourceCredentials =
    connectorId === ctx.librarySync.data_v2?.connectorId

  return { ...identity, isUsingSameSourceCredentials }
}

type ItemIdentityMembers<T extends SourceType> = Pick<
  SourcePlugin<T>,
  "toLinkIdentity" | "toShelfIdentity"
>

const linkIdentityDataBySource: {
  [T in SourceType]: (
    linkData: LinkDataForSource<T>,
  ) => Partial<LinkDataForSource<T>>
} = itemIdentityFields

/**
 * `toLinkIdentity` and `toShelfIdentity` of a source without connectors whose
 * files and folders have the same identity fields.
 */
export const sourceItemIdentity = <
  T extends Exclude<SourceType, SettingsConnectorType>,
>(
  type: T,
): ItemIdentityMembers<T> => {
  const toItemIdentity: ToSyncItemIdentity<T> = (item) =>
    toSourceIdentity({
      type,
      data: linkIdentityDataBySource[type](item.linkData),
    })

  return { toLinkIdentity: toItemIdentity, toShelfIdentity: toItemIdentity }
}

/**
 * `toLinkIdentity` and `toShelfIdentity` of a source whose links go through a
 * connector, and whose files and folders have the same identity fields.
 */
export const connectorItemIdentity = <T extends SettingsConnectorType>(
  type: T,
): ItemIdentityMembers<T> => {
  const toItemIdentity: ToSyncItemIdentity<T> = (item, ctx) =>
    toConnectorIdentity(ctx, {
      type,
      data: linkIdentityDataBySource[type](item.linkData),
    })

  return { toLinkIdentity: toItemIdentity, toShelfIdentity: toItemIdentity }
}

/** `findMovedLinks` for a source that finds no moved book file. */
export const findNoMovedLinks = async () => []
