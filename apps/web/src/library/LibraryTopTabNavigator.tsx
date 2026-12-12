import { useEffect, useMemo, useState } from "react"
import { Tab, Tabs, IconButton } from "@mui/material"
import { useLocation, Outlet } from "react-router"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { TopBarOverlayProvider } from "../navigation/TopBarOverlay"
import { Sync } from "@mui/icons-material"
import { useSignalValue } from "reactjrx"
import { syncSignal } from "../rxdb/replication/states"
import { triggerReplication } from "../rxdb/replication/triggerReplication"
import { ROUTES } from "../navigation/routes"
import { useLeaveScreen } from "../navigation/historyOverlays"

export const LibraryTopTabNavigator = () => {
  const location = useLocation()
  const { leaveScreen } = useLeaveScreen()
  const [syncActive, setSyncActive] = useState(false)
  const activeSyncs = useSignalValue(syncSignal, (state) => state.active)

  useEffect(() => {
    if (syncActive) {
      setTimeout(() => {
        setSyncActive(false)
      }, 2000)
    }
  }, [syncActive])

  const TopBarNavigationRightComponent = useMemo(
    () => (
      <IconButton
        aria-label="Sync library"
        disabled={activeSyncs > 0}
        onClick={() => {
          triggerReplication()
          setSyncActive(true)
        }}
        size="large"
        color="inherit"
      >
        <Sync />
      </IconButton>
    ),
    [activeSyncs],
  )

  return (
    <div
      style={{
        display: "flex",
        flexFlow: "column",
        overflow: "hidden",
        flex: 1,
      }}
    >
      <TopBarOverlayProvider
        topBar={
          <TopBarNavigation
            title="Library"
            showBack={false}
            hasSearch
            hasLockLibrary
            rightComponent={TopBarNavigationRightComponent}
          />
        }
      >
        <Tabs
          value={
            location.pathname === ROUTES.LIBRARY_ROOT
              ? ROUTES.LIBRARY_BOOKS
              : location.pathname
          }
          indicatorColor="primary"
          onChange={function showLibraryTab(_event, value: string) {
            leaveScreen(value, { replace: true })
          }}
        >
          <Tab label="Books" value={ROUTES.LIBRARY_BOOKS} />
          <Tab label="Shelves" value={ROUTES.LIBRARY_SHELVES} />
          <Tab label="Tags" value={ROUTES.LIBRARY_TAGS} />
        </Tabs>
        <Outlet />
      </TopBarOverlayProvider>
    </div>
  )
}
