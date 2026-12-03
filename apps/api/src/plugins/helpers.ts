import { find } from "../couch/dbHelpers.js"
import {
  type SafeMangoQuery,
  ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
  type LinkDataForSource,
  type ModelOf,
  type SettingsConnectorType,
} from "@oboku/shared"
import type { SyncContext } from "./types.js"

export const createError = (
  code: "unknown" | "unauthorized" | "rateLimitExceeded" = "unknown",
  previousError?: Error,
) => {
  switch (code) {
    case "unauthorized":
      return new ObokuSharedError(
        ObokuErrorCode.ERROR_DATASOURCE_UNAUTHORIZED,
        previousError,
      )
    case "rateLimitExceeded":
      return new ObokuSharedError(
        ObokuErrorCode.ERROR_DATASOURCE_RATE_LIMIT_EXCEEDED,
        previousError,
      )
    default:
      return new ObokuSharedError(
        ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN,
        previousError,
      )
  }
}

type CandidateModel = "link" | "obokucollection"

/**
 * A sync item's identity in a link's shape: its source `type` and the
 * `data` fields that identify its resource. Mango matches every field given,
 * so `data` holds the identity fields only.
 *
 * Distributive over `T`, so each source's identity is checked against its
 * own selector.
 */
type LinkIdentity<T extends SourceType = SourceType> = T extends SourceType
  ? { type: T; data: Partial<LinkDataForSource<T>> }
  : never

const candidateSelectors: {
  [Model in CandidateModel]: (
    identity: LinkIdentity,
  ) => SafeMangoQuery<ModelOf<Model>>["selector"]
} = {
  link: (identity) => identity,
  obokucollection: ({ type, data }) => ({ linkType: type, linkData: data }),
}

/**
 * Finds the links or collections whose stored identity is `identity`.
 *
 * `isUsingSameSourceCredentials` defaults to true: a library sync that reaches
 * a resource has credentials for it.
 */
export const findCandidates = async <Model extends CandidateModel>(
  ctx: Pick<SyncContext, "db">,
  model: Model,
  identity: LinkIdentity,
  isUsingSameSourceCredentials = true,
) => {
  const candidates = await find(ctx.db, model, {
    selector: candidateSelectors[model](identity),
  })

  return candidates.map((candidate) => ({
    ...candidate,
    isUsingSameSourceCredentials,
  }))
}

/**
 * {@link findCandidates} for the sources whose links go through a
 * connector, which is part of their identity. Without a `connectorId` it
 * finds nothing, and the library sync's credentials only reach the candidates
 * of its own connector.
 *
 * Matching is strict on purpose:
 * - A library sync is a scope, not an owner: it covers what it can see.
 * - The same resource can be reachable through several library syncs or
 *   connectors, each with valid credentials.
 * - Connectors to the same normalized server URL are still different
 *   identities. "Same server" may serve other flows, but sync only reuses an
 *   exact match, which keeps it non-destructive.
 */
export const findConnectorCandidates = async <Model extends CandidateModel>(
  ctx: Pick<SyncContext<SettingsConnectorType>, "db" | "librarySync">,
  model: Model,
  identity: LinkIdentity<SettingsConnectorType>,
) => {
  const { connectorId } = identity.data

  if (!connectorId) return []

  const isUsingSameSourceCredentials =
    connectorId === ctx.librarySync.data_v2?.connectorId

  return findCandidates(ctx, model, identity, isUsingSameSourceCredentials)
}

/** `findMovedLinks` for a source that finds no moved book file. */
export const findNoMovedLinks = async () => []
