import { type HttpApiClientWeb, useHttpClientApi } from "../../http"
import {
  UploadConnectorSelectionStep,
  type UploadConnectorSelectionStepProps,
} from "../../upload/UploadConnectorSelectionStep"
import {
  isSynologyAuthenticationError,
  type SynologyConnectorSession,
} from "./client"
import {
  type SynologySessionSource,
  useRequestSynologySession,
} from "./useRequestSynologySession"

export type SynologyAuthResult<TItem> = {
  connectorId: string
  items: TItem[]
  session: SynologyConnectorSession
}

/**
 * The connector step of the add-book dialog of a Synology source. It opens a
 * session for the connector and lists the top of the source with
 * `browseRoot`. When the NAS refuses the session it kept, it opens a new one
 * and lists again.
 */
export function SynologyConnectorSelectionStep<TItem>({
  sessionSource,
  browseRoot,
  ...props
}: Omit<
  UploadConnectorSelectionStepProps<SynologyAuthResult<TItem>>,
  "authenticate" | "connectorType" | "initialConnectorId"
> & {
  sessionSource: SynologySessionSource
  browseRoot: (params: {
    httpClientApi: HttpApiClientWeb
    session: SynologyConnectorSession
  }) => Promise<TItem[]>
}) {
  const requestSession = useRequestSynologySession(sessionSource)
  const httpClientApi = useHttpClientApi()

  async function authenticate(connectorId: string) {
    async function browseWithSession(session: SynologyConnectorSession) {
      return {
        connectorId,
        items: await browseRoot({ httpClientApi, session }),
        session,
      }
    }

    try {
      return await browseWithSession(await requestSession({ connectorId }))
    } catch (error) {
      if (!isSynologyAuthenticationError(error)) {
        throw error
      }

      sessionSource.sessionSignal.update(undefined)

      return browseWithSession(
        await requestSession({ connectorId, forceRefresh: true }),
      )
    }
  }

  return (
    <UploadConnectorSelectionStep<SynologyAuthResult<TItem>>
      {...props}
      authenticate={authenticate}
      connectorType={sessionSource.connectorType}
      initialConnectorId={sessionSource.sessionSignal.getValue()?.connectorId}
    />
  )
}
