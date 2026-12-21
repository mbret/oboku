import { Trans } from "@lingui/react/macro"
import { Alert, Button, Box, Stack } from "@mui/material"
import { PersonAdd, MarkEmailRead } from "@mui/icons-material"
import { useSignIn } from "../auth/useSignIn"
import { OrDivider } from "../common/OrDivider"
import { hasApiErrorCode, isCancelError } from "../errors/errors.shared"
import { GoogleSignInButton } from "../auth/GoogleSignInButton"
import { SignInForm, type SignInFormInputs } from "../auth/SignInForm"
import { Link } from "react-router"
import { ROUTES } from "../navigation/routes"
import { AuthPage } from "../auth/AuthPage"
import { ErrorAlert } from "../errors/ErrorMessage"
import { ObokuErrorCode } from "@oboku/shared"
import { useRequestMagicLink } from "../auth/useRequestMagicLink"
import { useForm } from "react-hook-form"

export const LoginScreen = () => {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { mutate, isPending, error } = useSignIn()
  const {
    mutate: requestMagicLink,
    error: requestMagicLinkError,
    status: requestMagicLinkStatus,
    isPending: isRequestMagicLinkPending,
  } = useRequestMagicLink()
  const { control, handleSubmit, watch } = useForm<SignInFormInputs>({
    defaultValues: {
      email: "",
      password: "",
    },
  })
  const email = watch("email")
  const canRequestMagicLink =
    !!email &&
    hasApiErrorCode(error, ObokuErrorCode.ERROR_SIGNIN_EMAIL_NO_VERIFIED)
  const displayedError =
    requestMagicLinkStatus === "success"
      ? null
      : requestMagicLinkError && !isCancelError(requestMagicLinkError)
        ? requestMagicLinkError
        : error && !isCancelError(error)
          ? error
          : null

  return (
    <AuthPage>
      {displayedError ? (
        <Box
          sx={{
            mb: 2,
          }}
        >
          <ErrorAlert error={displayedError} />
        </Box>
      ) : null}
      {requestMagicLinkStatus === "success" ? (
        <Box
          sx={{
            mb: 2,
          }}
        >
          <Alert severity="success">
            <Trans>
              Check your inbox for a magic link to verify this account and sign
              in.
            </Trans>
          </Alert>
        </Box>
      ) : null}
      <Stack
        sx={{
          gap: 1,
        }}
      >
        <SignInForm
          control={control}
          disabled={isPending}
          onSubmit={handleSubmit((data) => {
            mutate(data)
          })}
        />
        {canRequestMagicLink ? (
          <Button
            onClick={() => {
              requestMagicLink({
                email,
              })
            }}
            size="large"
            startIcon={<MarkEmailRead />}
            disabled={isPending || isRequestMagicLinkPending}
          >
            <Trans>Email me a magic link</Trans>
          </Button>
        ) : null}
        <Button variant="text" disabled>
          <Trans>I forgot my password</Trans>
        </Button>
      </Stack>
      <OrDivider />
      <Stack
        sx={{
          gap: 1,
        }}
      >
        <GoogleSignInButton
          onSignIn={function signInWithGoogle(googleIdToken) {
            mutate({ googleIdToken })
          }}
        />
        <Button
          component={Link}
          to={ROUTES.SIGN_UP}
          size="large"
          startIcon={<PersonAdd />}
        >
          <Trans>Sign up</Trans>
        </Button>
      </Stack>
    </AuthPage>
  )
}
