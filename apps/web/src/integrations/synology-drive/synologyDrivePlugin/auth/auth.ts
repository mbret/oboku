import { useCallback } from "react"
import { signal, type UseMutation$Options } from "reactjrx"
import type { SynologyDriveConnectorDocType } from "@oboku/shared"
import { signInSynologyDrive, type SynologyDriveSession } from "../client"
import { isProxiedThroughServer } from "../../../../connectors/connectorDetails"
import { useExtractConnectorData } from "../../../../connectors/useExtractConnectorData"
import { useHttpClientApi } from "../../../../http"

type SynologyDriveRequest = {
  connectorId: string
  forceRefresh?: boolean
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
  connectorData: SynologyDriveConnectorDocType,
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
      const existingSession = synologyDriveSessionSignal.getValue()
      const { data } = await extractConnectorData({
        connectorId: request.connectorId,
      })

      if (
        existingSession &&
        matchesSessionRequest(existingSession, request) &&
        matchesSessionConnectorData(existingSession, data) &&
        !isSynologyDriveSessionExpired(existingSession) &&
        !request.forceRefresh
      ) {
        return existingSession
      }

      const signInWithConnector = async () => {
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
      }

      try {
        return await signInWithConnector()
      } catch (error) {
        clearSynologyDriveSession()

        throw error
      }
    },
    [extractConnectorData, httpClientApi],
  )
}
