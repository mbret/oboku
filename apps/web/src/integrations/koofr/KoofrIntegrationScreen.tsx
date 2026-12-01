import { ConnectorInfoSection } from "../../connectors/ConnectorInfoSection"
import { Page } from "../../common/Page"
import { PageContainer } from "../../common/PageContainer"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"

export function KoofrIntegrationScreen() {
  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title="Koofr" showBack />
      <PageContainer disableGutters>
        <ConnectorInfoSection connectorType="koofr" />
      </PageContainer>
    </Page>
  )
}
