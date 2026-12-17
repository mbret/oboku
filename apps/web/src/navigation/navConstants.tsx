import { msg } from "@lingui/core/macro"
import {
  AccountCircleRounded,
  LocalLibraryRounded,
  CloudSyncRounded,
  HomeRounded,
  ExtensionRounded,
} from "@mui/icons-material"
import { ROUTES } from "./routes"

export const navItems = [
  {
    icon: HomeRounded,
    label: msg`Home`,
    route: ROUTES.HOME,
    matchPattern: "/",
  },
  {
    icon: LocalLibraryRounded,
    label: msg`Library`,
    route: ROUTES.LIBRARY_ROOT,
    matchPattern: "/library/*",
  },
  {
    icon: CloudSyncRounded,
    label: msg`Sync`,
    route: ROUTES.SYNC,
    matchPattern: "/sync/*",
  },
  {
    icon: ExtensionRounded,
    label: msg`Integrations`,
    route: ROUTES.INTEGRATIONS,
    matchPattern: "/integrations/*",
  },
  {
    icon: AccountCircleRounded,
    label: msg`Profile`,
    route: ROUTES.PROFILE,
    matchPattern: "/profile/*",
  },
]
