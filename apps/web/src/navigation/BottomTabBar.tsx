import { useLingui } from "@lingui/react/macro"
import { type ReactNode, memo } from "react"
import {
  Badge,
  BottomNavigationAction,
  BottomNavigation,
  Box,
} from "@mui/material"
import { Link, useLocation, matchPath } from "react-router"
import { navItems } from "./navConstants"
import { OfflineIcon } from "../common/OfflineIcon"
import { ROUTES } from "./routes"
import { useUnreadNotificationsCount } from "../notifications/inbox/useUnreadNotificationsCount"

export const BottomTabBar = memo(function BottomTabBar({
  children,
}: {
  children: ReactNode
}) {
  const { i18n } = useLingui()
  const { pathname } = useLocation()
  const { unreadCount } = useUnreadNotificationsCount()

  const activeRoute = navItems.find(({ matchPattern }) =>
    matchPath(matchPattern, pathname),
  )?.route

  return (
    <Box
      sx={{
        display: "flex",
        height: "100%",
        flexDirection: "column",
        flex: 1,
        overflow: "hidden",
        position: "relative",
      }}
    >
      {children}
      <OfflineIcon />
      <BottomNavigation value={activeRoute}>
        {navItems.map(({ icon: Icon, label, route }) => (
          <BottomNavigationAction
            key={route}
            aria-label={i18n._(label)}
            icon={
              route === ROUTES.PROFILE ? (
                <Badge badgeContent={unreadCount} color="error">
                  <Icon />
                </Badge>
              ) : (
                <Icon />
              )
            }
            value={route}
            component={Link}
            to={route}
          />
        ))}
      </BottomNavigation>
    </Box>
  )
})
