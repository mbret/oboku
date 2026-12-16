import { Routes, Route, Navigate, Outlet } from "react-router"
import { NavigationRouter } from "@oboku/react-router-navigation"
import { HomeScreen } from "../pages/HomeScreen"
import { LoginScreen } from "../pages/LoginScreen"
import { ReaderScreen } from "../reader/ReaderScreen"
import { BottomTabBar } from "./BottomTabBar"
import { DesktopDrawer } from "./DesktopDrawer"
import { ProfileScreen } from "../pages/profile/ProfileScreen"
import { ManageStorageScreen } from "../pages/profile/manage-storage/ManageStorageScreen"
import { QuotasScreen } from "../quotas/QuotasScreen"
import { LibraryTopTabNavigator } from "../library/LibraryTopTabNavigator"
import { BookDetailsScreen } from "../books/details/BookDetailsScreen"
import { ShelfDetailsScreen } from "../pages/shelves/ShelfDetailsScreen/ShelfDetailsScreen"
import { LibrarySyncsListScreen } from "../pages/sync/LibrarySyncsListScreen"
import { SearchScreen } from "../pages/SearchScreen"
import { SettingsScreen } from "../pages/SettingsScreen"
import { StatisticsScreen } from "../pages/StatisticsScreen"
import { LibraryBooksScreen } from "../library/books/LibraryBooksScreen"
import { LibraryShelvesScreen } from "../pages/library/LibraryShelvesScreen"
import { LibraryTagsScreen } from "../pages/library/LibraryTagsScreen"
import { TagBooksScreen } from "../pages/library/tags/$id/books/TagBooksScreen"
import { ShelfBooksScreen } from "../pages/shelves/$id/books/ShelfBooksScreen"
import { BookTagsScreen } from "../pages/books/$id/tags/BookTagsScreen"
import { BookShelvesScreen } from "../pages/books/$id/shelves/BookShelvesScreen"
import { BookMetadataProviderScreen } from "../pages/books/$id/metadata/$provider/BookMetadataProviderScreen"
import { BookOptimizeScreen } from "../pages/books/$id/optimize/BookOptimizeScreen"
import type { ReactNode } from "react"
import { useMediaQuery, useTheme } from "@mui/material"
import { SearchScreenExpanded } from "../search/SearchScreenExpanded"
import { useActiveProfile } from "../profiles"
import { LibrarySyncsTabNavigator } from "../librarySyncs/LibrarySyncsTabNavigator"
import { LibrarySyncsReportsScreen } from "../librarySyncs/reports/LibrarySyncsReportsScreen"
import { SecurityScreen } from "../pages/profile/SecurityScreen"
import { KoreaderSyncServerScreen } from "../integrations/koreader/server/KoreaderSyncServerScreen"
import { KoreaderProgressSyncScreen } from "../integrations/koreader/client/KoreaderProgressSyncScreen"
import { SendToKindleScreen } from "../integrations/kindle/SendToKindleScreen"
import { IntegrationsScreen } from "../integrations/IntegrationsScreen"
import { DropboxIntegrationScreen } from "../integrations/dropbox/DropboxIntegrationScreen"
import { GoogleIntegrationScreen } from "../integrations/google/GoogleIntegrationScreen"
import { OneDriveIntegrationScreen } from "../integrations/one-drive/OneDriveIntegrationScreen"
import { OpdsServersScreen } from "../integrations/opds/servers/OpdsServersScreen"
import { OpdsCatalogsScreen } from "../integrations/opds/catalogs/OpdsCatalogsScreen"
import { ServerIntegrationScreen } from "../integrations/server/ServerIntegrationScreen"
import { SynologyDriveIntegrationScreen } from "../integrations/synology/drive/SynologyDriveIntegrationScreen"
import { SynologyFileStationIntegrationScreen } from "../integrations/synology/file-station/SynologyFileStationIntegrationScreen"
import { WebdavIntegrationScreen } from "../integrations/webdav/WebdavIntegrationScreen"
import { KoofrIntegrationScreen } from "../integrations/koofr/KoofrIntegrationScreen"
import { ROUTES } from "./routes"
import { SignUpScreen } from "../pages/SignUpScreen"
import { SecretsScreen } from "../pages/profile/SecretsScreen"
import { NewLibrarySyncScreen } from "../pages/sync/NewLibrarySyncScreen"
import { LibrarySyncDetailsScreen } from "../pages/sync/LibrarySyncDetailsScreen"
import { AddConnectorScreen } from "../connectors/AddConnectorScreen"
import { EditConnectorScreen } from "../connectors/EditConnectorScreen"
import { plugins } from "../integrations/plugins/configure"
import { SignUpCompleteScreen } from "../pages/SignUpCompleteScreen"
import { MagicLinkCompleteScreen } from "../pages/MagicLinkCompleteScreen"
import { NotificationsScreen } from "../notifications/inbox/NotificationsScreen"
import { ReLoginScreen } from "../pages/ReloginScreen"

const AppShell = ({ children }: { children: ReactNode }) => {
  const theme = useTheme()
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"))

  if (isDesktop) {
    return <DesktopDrawer>{children}</DesktopDrawer>
  }

  return <>{children}</>
}

const AppShellRouteWrapper = () => (
  <AppShell>
    <Outlet />
  </AppShell>
)

const MobileTabBar = ({ children }: { children: ReactNode }) => {
  const theme = useTheme()
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"))

  if (isDesktop) {
    return <>{children}</>
  }

  return <BottomTabBar>{children}</BottomTabBar>
}

const MobileTabBarRouteWrapper = () => (
  <MobileTabBar>
    <Outlet />
  </MobileTabBar>
)

export const AppBrowserRouter = ({ children }: { children: ReactNode }) => {
  const hasSession = !!useActiveProfile().data

  const content = (
    <>
      <Routes>
        <Route
          path={ROUTES.LOGIN_MAGIC_LINK}
          element={<MagicLinkCompleteScreen />}
        />
        <Route
          path={ROUTES.SIGN_UP_COMPLETE}
          element={<SignUpCompleteScreen />}
        />
        {hasSession ? (
          <>
            <Route path={ROUTES.READER} element={<ReaderScreen />} />
            <Route path="*" element={<AppShellRouteWrapper />}>
              <Route
                path={ROUTES.BOOK_DETAILS.slice(1)}
                element={<BookDetailsScreen />}
              />
              <Route
                path={ROUTES.BOOK_TAGS.slice(1)}
                element={<BookTagsScreen />}
              />
              <Route
                path={ROUTES.BOOK_SHELVES.slice(1)}
                element={<BookShelvesScreen />}
              />
              <Route
                path={ROUTES.BOOK_OPTIMIZE.slice(1)}
                element={<BookOptimizeScreen />}
              />
              <Route
                path={ROUTES.BOOK_METADATA_PROVIDER.slice(1)}
                element={<BookMetadataProviderScreen />}
              />
              <Route
                path={ROUTES.SHELF_DETAILS.slice(1)}
                element={<ShelfDetailsScreen />}
              />
              <Route
                path={ROUTES.TAG_BOOKS.slice(1)}
                element={<TagBooksScreen />}
              />
              <Route
                path={ROUTES.SHELF_BOOKS.slice(1)}
                element={<ShelfBooksScreen />}
              />
              <Route path={ROUTES.SEARCH.slice(1)}>
                <Route index element={<SearchScreen />} />
                <Route
                  path=":search/:type"
                  element={<SearchScreenExpanded />}
                />
              </Route>
              <Route
                path={ROUTES.MANAGE_STORAGE.slice(1)}
                element={<ManageStorageScreen />}
              />
              <Route path={ROUTES.QUOTAS.slice(1)} element={<QuotasScreen />} />
              <Route
                path={ROUTES.NOTIFICATIONS.slice(1)}
                element={<NotificationsScreen />}
              />
              <Route
                path={ROUTES.SESSION_EXPIRED.slice(1)}
                element={<ReLoginScreen />}
              />
              <Route
                path={ROUTES.SECURITY.slice(1)}
                element={<SecurityScreen />}
              />
              <Route
                path={ROUTES.SECRETS.slice(1)}
                element={<SecretsScreen />}
              />
              <Route
                path={ROUTES.KOREADER_SYNC_SERVER.slice(1)}
                element={<KoreaderSyncServerScreen />}
              />
              <Route
                path={ROUTES.KOREADER_PROGRESS_SYNC.slice(1)}
                element={<KoreaderProgressSyncScreen />}
              />
              <Route
                path={ROUTES.OPDS_SERVERS.slice(1)}
                element={<OpdsServersScreen />}
              />
              <Route
                path={ROUTES.OPDS_CATALOGS.slice(1)}
                element={<OpdsCatalogsScreen />}
              />
              <Route
                path={ROUTES.SEND_TO_KINDLE.slice(1)}
                element={<SendToKindleScreen />}
              />
              <Route
                path={ROUTES.SETTINGS.slice(1)}
                element={<SettingsScreen />}
              />
              <Route
                path={ROUTES.STATISTICS.slice(1)}
                element={<StatisticsScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_DROPBOX.slice(1)}
                element={<DropboxIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_GOOGLE.slice(1)}
                element={<GoogleIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_KOOFR.slice(1)}
                element={<KoofrIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_ONE_DRIVE.slice(1)}
                element={<OneDriveIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_SERVER.slice(1)}
                element={<ServerIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_SYNOLOGY_DRIVE.slice(1)}
                element={<SynologyDriveIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_SYNOLOGY_FILE_STATION.slice(1)}
                element={<SynologyFileStationIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_WEBDAV.slice(1)}
                element={<WebdavIntegrationScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_CONNECTORS_NEW.slice(1)}
                element={<AddConnectorScreen />}
              />
              <Route
                path={ROUTES.INTEGRATION_CONNECTORS_EDIT.slice(1)}
                element={<EditConnectorScreen />}
              />
              <Route
                path={ROUTES.SYNC_NEW_LIBRARY_SYNC.slice(1)}
                element={<NewLibrarySyncScreen />}
              />
              <Route
                path={ROUTES.LIBRARY_SYNC_DETAILS.slice(1)}
                element={<LibrarySyncDetailsScreen />}
              />
              <Route path="*" element={<MobileTabBarRouteWrapper />}>
                <Route index element={<HomeScreen />} />
                <Route path="profile" element={<ProfileScreen />} />
                <Route path="integrations" element={<IntegrationsScreen />} />
                <Route path="library" element={<LibraryTopTabNavigator />}>
                  <Route index element={<Navigate to="books" replace />} />
                  <Route path="books" element={<LibraryBooksScreen />} />
                  <Route path="shelves" element={<LibraryShelvesScreen />} />
                  <Route path="tags" element={<LibraryTagsScreen />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
                <Route path="sync" element={<LibrarySyncsTabNavigator />}>
                  <Route
                    index
                    element={<Navigate to="library-syncs" replace />}
                  />
                  <Route
                    path="library-syncs"
                    element={<LibrarySyncsListScreen />}
                  />
                  <Route
                    path="reports"
                    element={<LibrarySyncsReportsScreen />}
                  />
                  <Route
                    path="*"
                    element={
                      <Navigate to={ROUTES.SYNC_LIBRARY_SYNCS} replace />
                    }
                  />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </>
        ) : (
          <>
            <Route path={ROUTES.LOGIN} element={<LoginScreen />} />
            <Route path={ROUTES.SIGN_UP} element={<SignUpScreen />} />
            <Route path="*" element={<Navigate to={ROUTES.LOGIN} replace />} />
          </>
        )}
      </Routes>
      {children}
    </>
  )

  return (
    <NavigationRouter>
      {plugins.reduce((Comp, { Provider }, index) => {
        if (Provider) {
          return <Provider key={index}>{Comp}</Provider>
        }
        return Comp
      }, content)}
    </NavigationRouter>
  )
}
