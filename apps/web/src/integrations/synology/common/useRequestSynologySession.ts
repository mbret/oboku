import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"
import { signal, type UseMutation$Options } from "reactjrx"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import {
  isProxiedThroughServer,
  isSelfSignedAllowed,
} from "../../../connectors/connectorDetails"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import type { SynologyConnectorSession } from "./client"

export type SynologyConnectorType = Extract<
  SettingsConnectorType,
  "synology-drive" | "synology-file-station"
>

type SynologyConnectorDocType = Extract<
  SettingsConnectorDocType,
  { type: SynologyConnectorType }
>

type SynologySessionRequest = {
  connectorId: string
  forceRefresh?: boolean
}

/** Holds the last session that a Synology source opened. */
export const createSynologySessionSignal = () =>
  signal<SynologyConnectorSession | undefined>({
    default: undefined,
  })

export type SynologySessionSignal = ReturnType<
  typeof createSynologySessionSignal
>

/** A Synology source's sessions: where it keeps the last one, and how it opens one. */
export type SynologySessionSource = {
  connectorType: SynologyConnectorType
  sessionSignal: SynologySessionSignal
  signIn: (params: {
    connection: ConnectionParams
    httpClientApi: HttpApiClientWeb
  }) => Promise<SynologyConnectorSession>
}

// Synology does not expose session expiry to the browser client, so we refresh
// cached SIDs conservatively before they can linger indefinitely.
export const SYNOLOGY_SESSION_MAX_AGE_MS = 15 * 60 * 1000

const matchesSessionRequest = (
  session: SynologyConnectorSession,
  request: SynologySessionRequest,
) => !!request.connectorId && session.connectorId === request.connectorId

const matchesSessionConnectorData = (
  session: SynologyConnectorSession,
  connectorData: SynologyConnectorDocType,
) =>
  session.auth.baseUrl === connectorData.url &&
  session.passwordAsSecretId === connectorData.passwordAsSecretId &&
  session.auth.username === connectorData.username &&
  session.proxyThroughServer === isProxiedThroughServer(connectorData) &&
  !!session.allowSelfSigned === isSelfSignedAllowed(connectorData)

export const isSynologySessionExpired = (session: SynologyConnectorSession) => {
  if (!session.createdAt) {
    return true
  }

  const createdAtTime = new Date(session.createdAt).getTime()

  if (Number.isNaN(createdAtTime)) {
    return true
  }

  return Date.now() - createdAtTime >= SYNOLOGY_SESSION_MAX_AGE_MS
}

/**
 * Gives the session of a connector of `connectorType`: the one in
 * `sessionSignal` while it is recent and matches the connector, else a new one
 * from `signIn`, which `sessionSignal` then holds.
 */
export const useRequestSynologySession = (
  { connectorType, sessionSignal, signIn }: SynologySessionSource,
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) => {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: connectorType },
    options,
  )
  const httpClientApi = useHttpClientApi()

  return async function requestSynologySession(
    request: SynologySessionRequest,
  ) {
    const existingSession = sessionSignal.getValue()
    const { data } = await extractConnectorData({
      connectorId: request.connectorId,
    })

    if (
      existingSession &&
      matchesSessionRequest(existingSession, request) &&
      matchesSessionConnectorData(existingSession, data) &&
      !isSynologySessionExpired(existingSession) &&
      !request.forceRefresh
    ) {
      return existingSession
    }

    const signInWithConnector = async () => {
      const session = await signIn({
        connection: data,
        httpClientApi,
      })
      const sessionWithConnector = {
        ...session,
        connectorId: request.connectorId,
        createdAt: new Date().toISOString(),
        passwordAsSecretId: data.passwordAsSecretId,
      }

      sessionSignal.update(sessionWithConnector)

      return sessionWithConnector
    }

    try {
      return await signInWithConnector()
    } catch (error) {
      sessionSignal.update(undefined)

      throw error
    }
  }
}
