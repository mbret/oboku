import { useLingui } from "@lingui/react/macro"
import type React from "react"
import { type ComponentProps, memo } from "react"
import AppBar from "@mui/material/AppBar"
import Toolbar from "@mui/material/Toolbar"
import Typography, { type TypographyProps } from "@mui/material/Typography"
import IconButton from "@mui/material/IconButton"
import {
  ArrowBackIosRounded,
  LockOpenRounded,
  MoreVertRounded,
  Search,
} from "@mui/icons-material"
import { alpha, Box, InputBase, styled, useTheme } from "@mui/material"
import { useGoBackOrReplaceWith } from "./goBackOrReplaceWith"
import { useNavigate } from "react-router"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../library/books/states"
import { lockLibrary } from "../library/libraryLock"
import { useSignalValue } from "reactjrx"
import { ROUTES } from "./routes"

const SearchInput = styled(InputBase)(({ theme }) => ({
  ".MuiInputBase-input": {
    padding: theme.spacing(1, 1, 1, 0),
    paddingLeft: `calc(1em + ${theme.spacing(4)})`,
    width: "100%",
  },
}))

const TitleTypography = styled(Typography)({
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
  overflow: "hidden",
})

export const TopBarNavigation = memo(function TopBarNavigation({
  title,
  showBack = true,
  position = "static",
  rightComponent,
  middleComponent,
  hasSearch = false,
  onMoreClick,
  goBackFallback,
  hasLockLibrary,
  color,
  TitleProps,
  ...rest
}: {
  title?: string
  showBack?: boolean
  rightComponent?: React.ReactNode
  middleComponent?: React.ReactNode
  hasSearch?: boolean
  hasLockLibrary?: boolean
  goBackFallback?: string
  onMoreClick?: () => void
  TitleProps?: TypographyProps
} & ComponentProps<typeof AppBar>) {
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const { t } = useLingui()
  const theme = useTheme()
  const paletteMode = theme.palette.mode
  const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
  const navigate = useNavigate()

  return (
    <AppBar
      position={position}
      {...((paletteMode === "light" || color === "transparent") && {
        elevation: 0,
      })}
      color={color}
      {...rest}
    >
      <Toolbar>
        {showBack && (
          <IconButton
            aria-label={t`Back`}
            edge="start"
            onClick={() => goBackOrReplaceWith(goBackFallback)}
            size="large"
            color="inherit"
            sx={{ mr: 1 }}
          >
            <ArrowBackIosRounded />
          </IconButton>
        )}
        <Box
          sx={{
            flexGrow: 1,
            overflow: "hidden",
          }}
        >
          {!hasSearch && !!title && (
            <TitleTypography
              variant="h6"
              style={{ flexGrow: 1 }}
              {...TitleProps}
            >
              {title}
            </TitleTypography>
          )}
          {hasSearch && (
            <Box
              sx={{
                position: "relative",
                borderRadius: 1,
                backgroundColor: alpha(theme.palette.common.white, 0.15),
                "&:hover": {
                  backgroundColor: alpha(theme.palette.common.white, 0.25),
                },
                marginLeft: 0,
                width: "100%",
              }}
              onClick={() => {
                navigate(ROUTES.SEARCH)
              }}
            >
              <Box
                sx={{
                  padding: theme.spacing(0, 2),
                  height: "100%",
                  position: "absolute",
                  pointerEvents: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Search />
              </Box>
              <SearchInput
                placeholder={t`Search`}
                readOnly
                sx={{
                  color: "inherit",
                }}
                inputProps={{ "aria-label": t`Search` }}
              />
            </Box>
          )}
          {middleComponent}
        </Box>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            ml: 2,
          }}
        >
          {hasLockLibrary && isLibraryUnlocked && (
            <IconButton
              aria-label={t`Lock library`}
              onClick={lockLibrary}
              size="large"
              color="inherit"
            >
              <LockOpenRounded />
            </IconButton>
          )}
          {rightComponent}
          {!rightComponent && !!onMoreClick && (
            <IconButton
              aria-label={t`More actions`}
              onClick={onMoreClick}
              size="large"
              color="inherit"
            >
              <MoreVertRounded />
            </IconButton>
          )}
        </Box>
      </Toolbar>
    </AppBar>
  )
})
