import type { SynologyConnectorType } from "./useRequestSynologySession"
import { ConnectorInfoSection } from "../../../connectors/ConnectorInfoSection"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"

/** The integration screen of a Synology source: its connectors. */
export function SynologyIntegrationScreen({
  connectorType,
  title,
}: {
  connectorType: SynologyConnectorType
  title: string
}) {
  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title={title} showBack />
      <PageContainer disableGutters>
        <ConnectorInfoSection connectorType={connectorType} />
      </PageContainer>
    </Page>
  )
}
