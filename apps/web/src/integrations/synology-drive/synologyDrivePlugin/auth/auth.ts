import { useCallback } from "react"
import { signal, type UseMutation$Options } from "reactjrx"
import type { SynologyDriveConnectorDocType } from "@oboku/shared"
import { signInSynologyDrive, type SynologyDriveSession } from "../client"
import { isProxiedThroughServer } from "../../../../connectors/connectorDetails"
import { useExtractConnectorData } from "../../../../connectors/useExtractConnectorData"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../../http"

type SynologyDriveRequest = {
  connectorId: string
  forceRefresh?: boolean
}

type SynologyDriveConnectorData = SynologyDriveConnectorDocType & {
  password: string
}

export const synologyDriveSessionSignal = signal<
  SynologyDriveSession | undefined
>({
  default: undefined,
})

// Synology does not expose session expiry to the browser client, so we refresh
// cached SIDs conservatively before they can linger indefinitely.
export const SYNOLOGY_DRIVE_SESSION_MAX_AGE_MS = 15 * 60 * 1000

const matchesSessionRequest = (
  session: SynologyDriveSession,
  request: SynologyDriveRequest,
) => !!request.connectorId && session.connectorId === request.connectorId

const matchesSessionConnectorData = (
  session: SynologyDriveSession,
  connectorData: SynologyDriveConnectorData,
) =>
  session.auth.baseUrl === connectorData.url &&
  session.passwordAsSecretId === connectorData.passwordAsSecretId &&
  session.auth.username === connectorData.username &&
  !!session.allowSelfSigned === !!connectorData.allowSelfSigned &&
  !!session.proxyThroughServer === isProxiedThroughServer(connectorData)

export const isSynologyDriveSessionExpired = (
  session: SynologyDriveSession,
) => {
  if (!session.createdAt) {
    return true
  }

  const createdAtTime = new Date(session.createdAt).getTime()

  if (Number.isNaN(createdAtTime)) {
    return true
  }

  return Date.now() - createdAtTime >= SYNOLOGY_DRIVE_SESSION_MAX_AGE_MS
}

export const clearSynologyDriveSession = () => {
  synologyDriveSessionSignal.update(undefined)
}

/**
 * The session of the connector `data` was read from: the one kept from its
 * last sign-in while it is recent and `data` is unchanged, else a new one.
 */
export const requestSynologyDriveSessionForConnectorData = async ({
  data,
  httpClientApi,
  request,
}: {
  data: SynologyDriveConnectorData
  httpClientApi: HttpApiClientWeb
  request: SynologyDriveRequest
}) => {
  const existingSession = synologyDriveSessionSignal.getValue()

  if (
    existingSession &&
    matchesSessionRequest(existingSession, request) &&
    matchesSessionConnectorData(existingSession, data) &&
    !isSynologyDriveSessionExpired(existingSession) &&
    !request.forceRefresh
  ) {
    return existingSession
  }

  try {
    const session = await signInSynologyDrive({
      connection: {
        url: data.url,
        username: data.username,
        password: data.password,
        allowSelfSigned: data.allowSelfSigned,
        proxyThroughServer: isProxiedThroughServer(data),
      },
      httpClientApi,
    })
    const sessionWithConnector = {
      ...session,
      connectorId: request.connectorId,
      createdAt: new Date().toISOString(),
      passwordAsSecretId: data.passwordAsSecretId,
    }

    synologyDriveSessionSignal.update(sessionWithConnector)

    return sessionWithConnector
  } catch (error) {
    clearSynologyDriveSession()

    throw error
  }
}

export const useRequestSynologyDriveSession = (
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) => {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: "synology-drive" },
    options,
  )
  const httpClientApi = useHttpClientApi()

  return useCallback(
    async (request: SynologyDriveRequest) => {
      const { data } = await extractConnectorData({
        connectorId: request.connectorId,
      })

      return requestSynologyDriveSessionForConnectorData({
        data,
        httpClientApi,
        request,
      })
    },
    [extractConnectorData, httpClientApi],
  )
}
