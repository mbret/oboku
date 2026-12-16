import { ConnectorInfoSection } from "../../../connectors/ConnectorInfoSection"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import { isConnectorOfType } from "../../../rxdb/collections/settings"
import { SynologySessionChip } from "./SynologySessionChip"
import type { SynologyConnectorType } from "./synologySessionQueryOptions"

/** The integration screen of a Synology source: its connectors, with their sessions. */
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
        <ConnectorInfoSection
          connectorType={connectorType}
          renderConnectorStatus={function renderSessionChip(connector) {
            return isConnectorOfType(connector, connectorType) ? (
              <SynologySessionChip connector={connector} />
            ) : null
          }}
        />
      </PageContainer>
    </Page>
  )
}
