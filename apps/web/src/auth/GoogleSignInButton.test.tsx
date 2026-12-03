import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../i18n/activateLocale"
import { GoogleSignInButton } from "./GoogleSignInButton"

const CLIENT_ID = "123-oboku.apps.googleusercontent.com"

const { useConfig, initialize, renderButton } = vi.hoisted(
  function createSpies() {
    return {
      useConfig: vi.fn(),
      initialize: vi.fn<typeof google.accounts.id.initialize>(),
      renderButton: vi.fn<typeof google.accounts.id.renderButton>(),
    }
  },
)

vi.mock("../config/useConfig", function mockConfig() {
  return { useConfig }
})

vi.mock("../integrations/google/gsi", async function mockLoadedGsi() {
  const { signal } = await import("reactjrx")

  return {
    gsiSignal: signal({
      default: {
        gsi: { accounts: { id: { initialize, renderButton } } },
        state: "loaded",
      },
    }),
  }
})

const renderGoogleSignInButton = async (onSignIn: (token: string) => void) => {
  await activateLocale("en")

  render(
    <I18nProvider i18n={i18n}>
      <GoogleSignInButton onSignIn={onSignIn} />
    </I18nProvider>,
  )
}

describe("GoogleSignInButton", () => {
  afterEach(function resetGoogle() {
    cleanup()
    initialize.mockReset()
    renderButton.mockReset()
  })

  it("renders Google's button and signs in with the ID token Google returns", async () => {
    useConfig.mockReturnValue({
      data: { GOOGLE_CLIENT_ID: CLIENT_ID, FEATURE_GOOGLE_SIGN_ENABLED: true },
    })
    const onSignIn = vi.fn()

    await renderGoogleSignInButton(onSignIn)

    await vi.waitFor(() => expect(renderButton).toHaveBeenCalled())
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: CLIENT_ID,
        use_fedcm_for_button: true,
      }),
    )

    initialize.mock.lastCall?.[0].callback?.({
      credential: "id-token",
      select_by: "btn",
    })

    expect(onSignIn).toHaveBeenCalledExactlyOnceWith("id-token")
  })

  it("shows a disabled button while the server has no Google client", async () => {
    useConfig.mockReturnValue({
      data: { FEATURE_GOOGLE_SIGN_ENABLED: false },
    })

    await renderGoogleSignInButton(vi.fn())

    await expect
      .element(screen.getByRole("button", { name: "Sign in with Google" }))
      .toBeDisabled()
    expect(renderButton).not.toHaveBeenCalled()
  })
})
