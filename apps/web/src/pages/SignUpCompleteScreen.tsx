import { Trans } from "@lingui/react/macro"
import { Box, Button, Stack } from "@mui/material"
import { Login } from "@mui/icons-material"
import { Link, useSearchParams } from "react-router"
import { AuthPage } from "../auth/AuthPage"
import { CompleteSignUpForm } from "../auth/CompleteSignUpForm"
import { useCompleteSignUp } from "../auth/useCompleteSignUp"
import { isCancelError } from "../errors/errors.shared"
import { ErrorAlert } from "../errors/ErrorMessage"
import { ROUTES } from "../navigation/routes"
import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import { CompleteAuthenticationGate } from "../auth/CompleteAuthenticationGate"

export const SignUpCompleteScreen = () => {
  const [searchParams] = useSearchParams()
  const token = searchParams.get("token")
  const { mutateAsync, error, status } = useCompleteSignUp()

  return (
    <CompleteAuthenticationGate completionStatus={status}>
      <AuthPage>
        {!token ? (
          <Box
            sx={{
              mb: 2,
            }}
          >
            <ErrorAlert
              error={
                new ObokuSharedError(
                  ObokuErrorCode.ERROR_SIGNUP_LINK_MISSING_TOKEN,
                )
              }
            />
          </Box>
        ) : null}
        {error && !isCancelError(error) ? (
          <Box
            sx={{
              mb: 2,
            }}
          >
            <ErrorAlert error={error} />
          </Box>
        ) : null}
        {token ? (
          <CompleteSignUpForm
            onSubmit={async (data) => {
              await mutateAsync({
                token,
                password: data.password,
              })
            }}
          />
        ) : null}
        <Stack
          sx={{
            gap: 1,
            mt: 3,
          }}
        >
          <Button
            component={Link}
            to={ROUTES.LOGIN}
            size="large"
            startIcon={<Login />}
          >
            <Trans>Back to sign in</Trans>
          </Button>
        </Stack>
      </AuthPage>
    </CompleteAuthenticationGate>
  )
}
