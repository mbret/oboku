import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { activateLocale } from "../i18n/activateLocale"
import { GSI_NOT_LOADED_MESSAGE } from "../integrations/google/gsi"
import { toastsSubject } from "../notifications/toasts"
import { GoogleSignInButton } from "./GoogleSignInButton"

const CLIENT_ID = "123-oboku.apps.googleusercontent.com"

const { useConfig, initialize, renderButton, loadedGsi, gsiSignal } =
  await vi.hoisted(async function createSpies() {
    const { signal } = await import("reactjrx")
    const initialize = vi.fn<typeof google.accounts.id.initialize>()
    const renderButton = vi.fn<typeof google.accounts.id.renderButton>()
    const loadedGsi = { accounts: { id: { initialize, renderButton } } }

    return {
      useConfig: vi.fn(),
      initialize,
      renderButton,
      loadedGsi,
      gsiSignal: signal<{ gsi: typeof loadedGsi | undefined }>({
        default: { gsi: loadedGsi },
      }),
    }
  })

vi.mock("../config/useConfig", function mockConfig() {
  return { useConfig }
})

vi.mock("../integrations/google/gsi", async function mockGsi(importOriginal) {
  return {
    ...(await importOriginal<typeof import("../integrations/google/gsi")>()),
    gsiSignal,
  }
})

const renderGoogleSignInButton = async (
  onSignIn: (token: string) => void,
  containerWidth?: number,
) => {
  await activateLocale("en")

  render(
    <I18nProvider i18n={i18n}>
      <div style={{ width: containerWidth }}>
        <GoogleSignInButton onSignIn={onSignIn} />
      </div>
    </I18nProvider>,
  )
}

describe("GoogleSignInButton", () => {
  afterEach(function resetGoogle() {
    cleanup()
    initialize.mockReset()
    renderButton.mockReset()
    gsiSignal.update({ gsi: loadedGsi })
  })

  it("renders Google's button and signs in with the ID token Google returns", async () => {
    useConfig.mockReturnValue({ data: { GOOGLE_CLIENT_ID: CLIENT_ID } })
    const onSignIn = vi.fn()

    await renderGoogleSignInButton(onSignIn)

    await vi.waitFor(function expectGoogleButtonRendered() {
      expect(renderButton).toHaveBeenCalled()
    })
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

  it("gives Google a whole number of pixels when its container's width has a fraction", async () => {
    useConfig.mockReturnValue({ data: { GOOGLE_CLIENT_ID: CLIENT_ID } })

    await renderGoogleSignInButton(vi.fn(), 359.69)

    await vi.waitFor(function expectGoogleButtonRendered() {
      expect(renderButton).toHaveBeenCalled()
    })
    expect(renderButton.mock.lastCall?.[1]).toEqual(
      expect.objectContaining({ width: 359 }),
    )
  })

  it("shows a disabled button while the server has no Google client", async () => {
    useConfig.mockReturnValue({ data: {} })

    await renderGoogleSignInButton(vi.fn())

    await expect
      .element(screen.getByRole("button", { name: "Sign in with Google" }))
      .toBeDisabled()
    expect(renderButton).not.toHaveBeenCalled()
  })

  it("says that Google's script has not loaded when the user clicks before it loads", async () => {
    useConfig.mockReturnValue({ data: { GOOGLE_CLIENT_ID: CLIENT_ID } })
    gsiSignal.update({ gsi: undefined })
    const showToast = vi.fn()
    const toastsSubscription = toastsSubject.subscribe(showToast)

    await renderGoogleSignInButton(vi.fn())
    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    )

    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        severity: "error",
        description: i18n._(GSI_NOT_LOADED_MESSAGE),
      }),
    )
    toastsSubscription.unsubscribe()
  })
})
