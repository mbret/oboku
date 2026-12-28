import { useLingui } from "@lingui/react/macro"
import { ListItemLink } from "../common/lists"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { type Plugin, plugins } from "./plugins/configure"
import { getSourceIntegrationPath } from "./plugins/sourceUrlSegment"
import type { SourceIntegration } from "./plugins/types"
import {
  useGetIsPluginEnabled,
  useGetIsPluginVisible,
} from "./plugins/useIsPluginEnabled"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"
import { Page } from "../common/Page"
import { CatalogsSection } from "./catalogs/CatalogsSection"
import { ReadingAppsSection } from "./reading-apps/ReadingAppsSection"

type ListedSource = {
  plugin: Plugin
  integration: SourceIntegration
}

function IntegrationListItem({ plugin, integration }: ListedSource) {
  const isPluginVisible = useGetIsPluginVisible()
  const isPluginEnabled = useGetIsPluginEnabled()

  if (!isPluginVisible(plugin)) return null

  return (
    <ListItemLink
      to={getSourceIntegrationPath(plugin.type)}
      icon={<plugin.Icon />}
      primary={plugin.name}
      secondary={integration.description}
      disabled={!isPluginEnabled(plugin)}
    />
  )
}

export function IntegrationsScreen() {
  const { t } = useLingui()
  const listedSources = plugins
    .flatMap(function toListedSource(plugin): ListedSource[] {
      return plugin.integration
        ? [{ plugin, integration: plugin.integration }]
        : []
    })
    .toSorted((a, b) => a.plugin.name.localeCompare(b.plugin.name))

  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title={t`Integrations`} showBack={false} />
      <PageContainer disableGutters>
        <PageSection>
          {listedSources.map(function toIntegrationListItem(source) {
            return <IntegrationListItem key={source.plugin.type} {...source} />
          })}
        </PageSection>
        <ReadingAppsSection />
        <CatalogsSection />
      </PageContainer>
    </Page>
  )
}
