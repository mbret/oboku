import { Trans, useLingui } from "@lingui/react/macro"
import { Alert, Container, Typography, styled } from "@mui/material"
import { useForm } from "react-hook-form"
import { Navigate, useLocation, useNavigate } from "react-router"
import { useSignIn } from "../auth/useSignIn"
import { SignInForm, type SignInFormInputs } from "../auth/SignInForm"
import { GoogleSignInButton } from "../auth/GoogleSignInButton"
import { useActiveProfile } from "../profiles"
import { Page } from "../common/Page"
import { OrDivider } from "../common/OrDivider"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { ErrorAlert } from "../errors/ErrorMessage"
import { isCancelError } from "../errors/errors.shared"
import { ROUTES } from "../navigation/routes"
import { isFromLocationState } from "../navigation/locationState"

const ContentContainer = styled(Container)(({ theme }) => ({
  flex: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  gap: theme.spacing(2),
  paddingTop: theme.spacing(4),
}))

const SignedInAsText = styled(Typography)(({ theme }) => ({
  color: theme.palette.text.secondary,
}))

export const ReLoginScreen = () => {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { data: auth } = useActiveProfile()
  const location = useLocation()
  const navigate = useNavigate()
  const { mutate, isPending, isIdle, error } = useSignIn({
    onSuccess: ({ switchedAccount }) => {
      if (!switchedAccount && isFromLocationState(location.state)) {
        navigate(-1)
      } else {
        navigate(ROUTES.HOME, { replace: true })
      }
    },
  })
  const { control, handleSubmit } = useForm<SignInFormInputs>({
    defaultValues: {
      email: auth?.email ?? "",
      password: "",
    },
  })

  if (!auth?.needsRelogin) {
    return isIdle ? <Navigate to={ROUTES.HOME} replace /> : null
  }

  const displayedError = error && !isCancelError(error) ? error : null
  const signedInEmail = auth.email

  return (
    <Page>
      <TopBarNavigation title={t`Sign in again`} goBackFallback={ROUTES.HOME} />
      <ContentContainer maxWidth="xs">
        <Alert severity="warning">
          <Trans>Your session has expired. Sign in again to continue.</Trans>
        </Alert>
        {signedInEmail ? (
          <SignedInAsText>
            <Trans>Signed in as {signedInEmail}</Trans>
          </SignedInAsText>
        ) : null}
        {displayedError ? <ErrorAlert error={displayedError} /> : null}
        <SignInForm
          control={control}
          disabled={isPending}
          onSubmit={handleSubmit((data) => {
            mutate(data)
          })}
        />
        <OrDivider />
        <GoogleSignInButton
          onSignIn={function signInWithGoogle(googleIdToken) {
            mutate({ googleIdToken })
          }}
        />
      </ContentContainer>
    </Page>
  )
}
