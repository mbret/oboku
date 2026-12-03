import { Box, Button, styled } from "@mui/material"
import { Google } from "@mui/icons-material"
import { useLingui } from "@lingui/react/macro"
import { useEffect, useEffectEvent, useState } from "react"
import { useSignalValue } from "reactjrx"
import { useConfig } from "../config/useConfig"
import { gsiSignal } from "../integrations/google/gsi"
import { useResolvedThemeMode } from "../theme/useResolvedThemeMode"

const GOOGLE_BUTTON_MAX_WIDTH = 400
const GOOGLE_LARGE_BUTTON_HEIGHT = 40

const GoogleButtonBox = styled(Box)({
  display: "flex",
  justifyContent: "center",
  minHeight: GOOGLE_LARGE_BUTTON_HEIGHT,
  // Google's button document is light. When its iframe inherits the page's
  // dark color scheme, the browser paints an opaque white backdrop around it.
  colorScheme: "light",
})

type GoogleSignInButtonProps = {
  /** Called with the ID token of the Google account the user signs in with. */
  onSignIn: (googleIdToken: string) => void
}

/**
 * Google's own "Sign in with Google" button. Until Google's script loads, or
 * while the server has no Google client, a disabled button takes its place.
 */
export function GoogleSignInButton({ onSignIn }: GoogleSignInButtonProps) {
  const { data: config } = useConfig()
  const { gsi } = useSignalValue(gsiSignal)
  const themeMode = useResolvedThemeMode()
  const { i18n } = useLingui()
  const [buttonContainer, setButtonContainer] = useState<HTMLElement | null>(
    null,
  )
  const signInWithIdToken = useEffectEvent(onSignIn)
  const clientId = config?.GOOGLE_CLIENT_ID
  const locale = i18n.locale

  useEffect(
    function renderGoogleButton() {
      if (!gsi || !clientId || !buttonContainer) return

      gsi.accounts.id.initialize({
        client_id: clientId,
        ux_mode: "popup",
        use_fedcm_for_button: true,
        callback: function signInWithGoogleCredential(response) {
          signInWithIdToken(response.credential)
        },
      })
      gsi.accounts.id.renderButton(buttonContainer, {
        type: "standard",
        size: "large",
        text: "signin_with",
        shape: "rectangular",
        logo_alignment: "center",
        theme: themeMode === "dark" ? "filled_black" : "outline",
        width: Math.min(buttonContainer.clientWidth, GOOGLE_BUTTON_MAX_WIDTH),
        locale,
      })
    },
    [gsi, clientId, buttonContainer, themeMode, locale],
  )

  if (!gsi || !config?.FEATURE_GOOGLE_SIGN_ENABLED) {
    return (
      <Button size="large" startIcon={<Google />} disabled>
        Sign in with Google
      </Button>
    )
  }

  return <GoogleButtonBox ref={setButtonContainer} />
}
