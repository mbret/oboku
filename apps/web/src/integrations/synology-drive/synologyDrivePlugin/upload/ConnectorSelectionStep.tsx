import type { SynologyDriveBrowseItem } from "@oboku/synology"
import { memo } from "react"
import { useHttpClientApi } from "../../../../http"
import {
  UploadConnectorSelectionStep,
  type UploadConnectorSelectionStepProps,
} from "../../../../upload/UploadConnectorSelectionStep"
import {
  clearSynologyDriveSession,
  synologyDriveSessionSignal,
  useRequestSynologyDriveSession,
} from "../auth/auth"
import {
  isSynologyAuthenticationError,
  type SynologyConnectorSession,
} from "../../../synology/client"
import { browseSynologyDrive } from "../client"

export type SynologyAuthResult = {
  connectorId: string
  items: SynologyDriveBrowseItem[]
  session: SynologyConnectorSession
}

export const ConnectorSelectionStep = memo(function ConnectorSelectionStep(
  props: Omit<
    UploadConnectorSelectionStepProps<SynologyAuthResult>,
    "authenticate" | "initialConnectorId"
  >,
) {
  const requestSynologyDriveSession = useRequestSynologyDriveSession()
  const httpClientApi = useHttpClientApi()
  const authenticate = async (connectorId: string) => {
    const session = await requestSynologyDriveSession({ connectorId })

    try {
      const response = await browseSynologyDrive({ httpClientApi, session })

      return {
        connectorId,
        items: response.items,
        session,
      }
    } catch (error) {
      if (!isSynologyAuthenticationError(error)) {
        throw error
      }

      clearSynologyDriveSession()

      const refreshedSession = await requestSynologyDriveSession({
        connectorId,
        forceRefresh: true,
      })
      const response = await browseSynologyDrive({
        httpClientApi,
        session: refreshedSession,
      })

      return {
        connectorId,
        items: response.items,
        session: refreshedSession,
      }
    }
  }

  return (
    <UploadConnectorSelectionStep<SynologyAuthResult>
      {...props}
      authenticate={authenticate}
      initialConnectorId={synologyDriveSessionSignal.getValue()?.connectorId}
    />
  )
})
