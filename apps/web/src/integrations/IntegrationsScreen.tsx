import type { ComponentType } from "react"
import type { SvgIconProps } from "@mui/material"
import { ListItemLink } from "../common/lists"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { ROUTES } from "../navigation/routes"
import type { Plugin } from "./plugins/configure"
import {
  useGetIsPluginEnabled,
  useGetIsPluginVisible,
} from "./plugins/useIsPluginEnabled"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"
import { Page } from "../common/Page"
import { CatalogsSection } from "./catalogs/CatalogsSection"
import { ReadingAppsSection } from "./reading-apps/ReadingAppsSection"
import { plugin as dropboxPlugin } from "./dropbox/dropboxPlugin"
import { plugin as googleDrivePlugin } from "./google/googleDrivePlugin"
import { plugin as koofrPlugin } from "./koofr/koofrPlugin"
import { plugin as oneDrivePlugin } from "./one-drive/oneDrivePlugin"
import { plugin as opdsPlugin } from "./opds/opdsPlugin"
import { plugin as serverPlugin } from "./server/serverPlugin"
import { plugin as synologyDrivePlugin } from "./synology/drive/synologyDrivePlugin"
import { plugin as synologyFileStationPlugin } from "./synology/file-station/synologyFileStationPlugin"
import webdavPlugin from "./webdav/webdavPlugin"

function IntegrationListItem({
  to,
  name,
  description,
  Icon,
  plugin,
}: {
  to: string
  name: string
  description: string
  Icon: ComponentType<SvgIconProps>
  plugin: Plugin
}) {
  const isPluginVisible = useGetIsPluginVisible()
  const isPluginEnabled = useGetIsPluginEnabled()

  if (!isPluginVisible(plugin)) return null

  return (
    <ListItemLink
      to={to}
      icon={<Icon />}
      primary={name}
      secondary={description}
      disabled={!isPluginEnabled(plugin)}
    />
  )
}

export function IntegrationsScreen() {
  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title="Integrations" showBack={false} />
      <PageContainer disableGutters>
        <PageSection>
          <IntegrationListItem
            to={ROUTES.INTEGRATION_DROPBOX}
            name="Dropbox"
            description="Manage contents from Dropbox"
            Icon={dropboxPlugin.Icon}
            plugin={dropboxPlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_GOOGLE}
            name="Google"
            description="Manage contents from Google Drive"
            Icon={googleDrivePlugin.Icon}
            plugin={googleDrivePlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_KOOFR}
            name="Koofr"
            description="Manage contents from Koofr"
            Icon={koofrPlugin.Icon}
            plugin={koofrPlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_ONE_DRIVE}
            name="OneDrive"
            description="Manage contents from Microsoft OneDrive"
            Icon={oneDrivePlugin.Icon}
            plugin={oneDrivePlugin}
          />
          <IntegrationListItem
            to={ROUTES.OPDS_CATALOGS}
            name="OPDS catalogs"
            description="Sync the free books of an OPDS catalog, like Komga or Calibre-Web"
            Icon={opdsPlugin.Icon}
            plugin={opdsPlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_SERVER}
            name="Server files"
            description="Manage contents from your oboku server"
            Icon={serverPlugin.Icon}
            plugin={serverPlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_SYNOLOGY_DRIVE}
            name="Synology Drive"
            description="Browse a Synology Drive library and add books by stable file id"
            Icon={synologyDrivePlugin.Icon}
            plugin={synologyDrivePlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_SYNOLOGY_FILE_STATION}
            name="Synology File Station"
            description="Browse the shared folders of a Synology NAS and add books by path"
            Icon={synologyFileStationPlugin.Icon}
            plugin={synologyFileStationPlugin}
          />
          <IntegrationListItem
            to={ROUTES.INTEGRATION_WEBDAV}
            name="WebDAV"
            description="Manage contents from WebDAV"
            Icon={webdavPlugin.Icon}
            plugin={webdavPlugin}
          />
        </PageSection>
        <ReadingAppsSection />
        <CatalogsSection />
      </PageContainer>
    </Page>
  )
}
