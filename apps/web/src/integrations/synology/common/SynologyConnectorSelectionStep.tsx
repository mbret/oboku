import { useHttpClientApi } from "../../../http"
import {
  UploadConnectorSelectionStep,
  type UploadConnectorSelectionStepProps,
} from "../../../upload/UploadConnectorSelectionStep"
import type { SynologyConnectorSession } from "./client"
import type { SynologyRootBrowser } from "./useConnectSynology"
import {
  type SynologySessionSource,
  useWithSynologySession,
} from "./useWithSynologySession"

export type SynologyAuthResult<TItem> = {
  connectorId: string
  items: TItem[]
  session: SynologyConnectorSession
}

/**
 * The connector step of the add-book dialog of a Synology source. It lists the
 * top of the source with `browseRoot`, in the session of the connector.
 */
export function SynologyConnectorSelectionStep<TItem>({
  sessionSource,
  browseRoot,
  ...props
}: Omit<
  UploadConnectorSelectionStepProps<SynologyAuthResult<TItem>>,
  "authenticate" | "connectorType"
> & {
  sessionSource: SynologySessionSource
  browseRoot: SynologyRootBrowser<TItem>
}) {
  const withSynologySession = useWithSynologySession(sessionSource)
  const httpClientApi = useHttpClientApi()

  function authenticate(connectorId: string) {
    return withSynologySession(
      connectorId,
      async function browseRootWithSession(session) {
        return {
          connectorId,
          items: await browseRoot({ httpClientApi, session }),
          session,
        }
      },
    )
  }

  return (
    <UploadConnectorSelectionStep<SynologyAuthResult<TItem>>
      {...props}
      authenticate={authenticate}
      connectorType={sessionSource.connectorType}
    />
  )
}
