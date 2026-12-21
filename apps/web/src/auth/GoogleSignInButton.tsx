import { Box, Button, type ButtonProps, styled } from "@mui/material"
import { Google } from "@mui/icons-material"
import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useEffectEvent, useState } from "react"
import { useMeasure } from "react-use"
import { useSignalValue } from "reactjrx"
import { useConfig } from "../config/useConfig"
import { GSI_NOT_LOADED_MESSAGE, gsiSignal } from "../integrations/google/gsi"
import { notifyError } from "../notifications/toasts"
import { useResolvedThemeMode } from "../theme/useResolvedThemeMode"

const GOOGLE_BUTTON_MAX_WIDTH = 400
const GOOGLE_LARGE_BUTTON_HEIGHT = 40

const GoogleButtonBox = styled(Box)({
  display: "flex",
  justifyContent: "center",
  minHeight: GOOGLE_LARGE_BUTTON_HEIGHT,
  // Google's button document is light. An iframe whose color scheme differs
  // from its document's gets an opaque white canvas:
  // https://drafts.csswg.org/css-color-adjust-1/#color-scheme-effect
  colorScheme: "light",
})

type GoogleSignInButtonProps = {
  onSignIn: (googleIdToken: string) => void
}

export function GoogleSignInButton({ onSignIn }: GoogleSignInButtonProps) {
  const { i18n } = useLingui()
  const { data: config } = useConfig()
  const { gsi } = useSignalValue(gsiSignal)
  const clientId = config?.GOOGLE_CLIENT_ID

  if (!clientId) {
    return <PlaceholderGoogleSignInButton disabled />
  }

  if (!gsi) {
    return (
      <PlaceholderGoogleSignInButton
        onClick={function explainThatGoogleScriptHasNotLoaded() {
          notifyError(new Error(i18n._(GSI_NOT_LOADED_MESSAGE)))
        }}
      />
    )
  }

  return (
    <RenderedGoogleSignInButton
      key={clientId}
      gsi={gsi}
      clientId={clientId}
      onSignIn={onSignIn}
    />
  )
}

function PlaceholderGoogleSignInButton(props: ButtonProps) {
  return (
    <Button size="large" startIcon={<Google />} {...props}>
      <Trans>Sign in with Google</Trans>
    </Button>
  )
}

function RenderedGoogleSignInButton({
  gsi,
  clientId,
  onSignIn,
}: GoogleSignInButtonProps & { gsi: typeof google; clientId: string }) {
  const themeMode = useResolvedThemeMode()
  const { i18n } = useLingui()
  const [buttonContainer, setButtonContainer] = useState<HTMLElement | null>(
    null,
  )
  const [measureButtonContainer, { width: containerWidth }] =
    useMeasure<HTMLElement>()
  const signInWithIdToken = useEffectEvent(onSignIn)
  const locale = i18n.locale
  // Google rejects a width with a fraction, such as 359.69, and then draws
  // its narrow default button.
  const buttonWidth = Math.floor(
    Math.min(containerWidth, GOOGLE_BUTTON_MAX_WIDTH),
  )

  useEffect(
    function initializeGoogleSignIn() {
      gsi.accounts.id.initialize({
        client_id: clientId,
        ux_mode: "popup",
        use_fedcm_for_button: true,
        callback: function signInWithGoogleCredential(response) {
          signInWithIdToken(response.credential)
        },
      })
    },
    [gsi, clientId],
  )

  useEffect(
    function renderGoogleButton() {
      const isContainerMeasured = buttonWidth > 0

      if (!buttonContainer || !isContainerMeasured) return

      gsi.accounts.id.renderButton(buttonContainer, {
        type: "standard",
        size: "large",
        text: "signin_with",
        shape: "rectangular",
        logo_alignment: "center",
        theme: themeMode === "dark" ? "filled_black" : "outline",
        width: buttonWidth,
        locale,
      })
    },
    [gsi, buttonContainer, buttonWidth, themeMode, locale],
  )

  return (
    <GoogleButtonBox
      ref={function attachButtonContainer(element: HTMLElement | null) {
        setButtonContainer(element)

        if (element) measureButtonContainer(element)
      }}
    />
  )
}
