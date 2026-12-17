import { Trans, useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { Typography, useTheme, Button, Box } from "@mui/material"
import { useNavigate } from "react-router"
import ContinueReadingAsset from "../assets/continue-reading.svg"
import { useContinueReadingBooks } from "../home/useContinueReadingBooks"
import { ContinueReadingSection } from "../home/ContinueReadingSection"
import { RecentlyAddedSection } from "../home/RecentlyAddedSection"
import { ROUTES } from "../navigation/routes"
import { ContinueShelvesSection } from "../home/ContinueShelvesSection"
import { Page } from "../common/Page"

export const HomeScreen = memo(function HomeScreen() {
  const { t } = useLingui()
  const theme = useTheme()
  const navigate = useNavigate()
  const { data: continueReadingBooks, isPending } = useContinueReadingBooks()

  return (
    <Page bottomGutter={false}>
      <TopBarNavigation
        title={t`Home`}
        showBack={false}
        hasSearch
        hasLockLibrary
      />
      <Box
        sx={{
          pb: 2,
        }}
      >
        {continueReadingBooks.length === 0 && !isPending && (
          <div
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: theme.spacing(5),
              alignItems: "center",
              display: "flex",
              flexFlow: "column",
            }}
          >
            <img
              src={ContinueReadingAsset}
              alt="img"
              style={{
                width: "100%",
                maxHeight: 300,
                objectFit: "contain",
                paddingBottom: theme.spacing(3),
              }}
            />
            <Typography
              style={{ maxWidth: 300, paddingBottom: theme.spacing(2) }}
              variant="body1"
              align="center"
            >
              <Trans>
                Looks like you are not reading anything right now. How about
                starting today ?
              </Trans>
            </Typography>
            <Button
              variant="outlined"
              color="primary"
              size="large"
              onClick={() => navigate(ROUTES.LIBRARY_BOOKS, { replace: true })}
            >
              <Trans>Explore my library</Trans>
            </Button>
          </div>
        )}
        <ContinueReadingSection />
        <RecentlyAddedSection />
        <ContinueShelvesSection />
      </Box>
    </Page>
  )
})
