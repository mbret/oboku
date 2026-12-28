import { Trans } from "@lingui/react/macro"
import { Home } from "@mui/icons-material"
import { Alert, Button, Stack } from "@mui/material"
import { ROUTES } from "../navigation/routes"
import { AuthPage } from "./AuthPage"
import { Link } from "react-router"

export const SignOutBeforeContinuePage = () => {
  return (
    <AuthPage>
      <Stack
        sx={{
          gap: 2,
        }}
      >
        <Alert severity="warning">
          <Trans>
            You are already signed in. Sign out first if you want to continue.
          </Trans>
        </Alert>
        <Button
          component={Link}
          to={ROUTES.HOME}
          size="large"
          startIcon={<Home />}
        >
          <Trans>Home</Trans>
        </Button>
      </Stack>
    </AuthPage>
  )
}
