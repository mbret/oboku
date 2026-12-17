import type { ComponentProps } from "react"
import { Page } from "../common/Page"
import { PageContainer } from "../common/PageContainer"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { ConnectorInfoSection } from "./ConnectorInfoSection"

export function ConnectorIntegrationScreen({
  title,
  ...connectorInfoSectionProps
}: { title: string } & ComponentProps<typeof ConnectorInfoSection>) {
  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title={title} showBack />
      <PageContainer disableGutters>
        <ConnectorInfoSection {...connectorInfoSectionProps} />
      </PageContainer>
    </Page>
  )
}
