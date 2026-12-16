import { ConnectorInfoSection } from "../../../connectors/ConnectorInfoSection"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import { SynologySessionChip } from "./SynologySessionChip"
import type { SynologyConnectorType } from "./useSynologySession"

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
          renderConnectorStatus={function renderSessionChip(connectorId) {
            return (
              <SynologySessionChip
                connectorId={connectorId}
                connectorType={connectorType}
              />
            )
          }}
        />
      </PageContainer>
    </Page>
  )
}
