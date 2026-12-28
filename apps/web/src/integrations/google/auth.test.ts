import { beforeAll, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../i18n/activateLocale"
import { CancelError } from "../../errors/errors.shared"
import {
  requestGoogleAccessToken,
  requestGoogleAuthorizationCode,
} from "./auth"

const CLIENT_ID = "123-oboku.apps.googleusercontent.com"
const SCOPES = ["https://www.googleapis.com/auth/drive.file", "openid", "email"]

const CODE_RESPONSE: google.accounts.oauth2.CodeResponse = {
  code: "4/authorization-code",
  scope: SCOPES.join(" "),
  state: "",
  error: "",
  error_description: "",
  error_uri: "",
}

const TOKEN_RESPONSE: google.accounts.oauth2.TokenResponse = {
  access_token: "token",
  expires_in: "3599",
  scope: SCOPES.join(" "),
  token_type: "Bearer",
  hd: "",
  prompt: "",
  state: "",
  error: "",
  error_description: "",
  error_uri: "",
}

const POPUP_CLOSED: google.accounts.oauth2.ClientConfigError = {
  name: "Error",
  message: "Popup window closed",
  type: "popup_closed",
}

const POPUP_BLOCKED: google.accounts.oauth2.ClientConfigError = {
  name: "Error",
  message: "Failed to open popup window",
  type: "popup_failed_to_open",
}

/** A Google sign-in script whose popup answers `answer` once opened. */
const createGsi = (
  answer: (config: google.accounts.oauth2.CodeClientConfig) => void,
) => {
  const initCodeClient = vi.fn(function createCodeClient(
    config: google.accounts.oauth2.CodeClientConfig,
  ) {
    return {
      requestCode: function openPopup() {
        answer(config)
      },
    }
  })

  return { gsi: { accounts: { oauth2: { initCodeClient } } }, initCodeClient }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("requestGoogleAuthorizationCode", () => {
  it("opens Google's popup for only these scopes and resolves with its code", async () => {
    const { gsi, initCodeClient } = createGsi(function grant(config) {
      config.callback?.(CODE_RESPONSE)
    })

    await expect(
      requestGoogleAuthorizationCode({
        gsi,
        scopes: SCOPES,
        clientId: CLIENT_ID,
      }),
    ).resolves.toBe(CODE_RESPONSE.code)
    expect(initCodeClient).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: CLIENT_ID,
        scope: SCOPES.join(" "),
        ux_mode: "popup",
        select_account: true,
        include_granted_scopes: false,
      }),
    )
  })

  it("cancels when the user closes the popup", async () => {
    const { gsi } = createGsi(function closePopup(config) {
      config.error_callback?.(POPUP_CLOSED)
    })

    await expect(
      requestGoogleAuthorizationCode({
        gsi,
        scopes: SCOPES,
        clientId: CLIENT_ID,
      }),
    ).rejects.toBeInstanceOf(CancelError)
  })

  it("asks to allow pop-ups when Google's window cannot open", async () => {
    const { gsi } = createGsi(function blockPopup(config) {
      config.error_callback?.(POPUP_BLOCKED)
    })

    await expect(
      requestGoogleAuthorizationCode({
        gsi,
        scopes: SCOPES,
        clientId: CLIENT_ID,
      }),
    ).rejects.toThrow("Allow pop-ups for oboku")
  })

  it("cancels when the user denies the consent screen", async () => {
    const { gsi } = createGsi(function deny(config) {
      config.callback?.({ ...CODE_RESPONSE, code: "", error: "access_denied" })
    })

    await expect(
      requestGoogleAuthorizationCode({
        gsi,
        scopes: SCOPES,
        clientId: CLIENT_ID,
      }),
    ).rejects.toBeInstanceOf(CancelError)
  })

  it("fails with Google's description of any other error", async () => {
    const { gsi } = createGsi(function refuse(config) {
      config.callback?.({
        ...CODE_RESPONSE,
        code: "",
        error: "invalid_request",
        error_description: "Missing required parameter: scope",
      })
    })

    await expect(
      requestGoogleAuthorizationCode({
        gsi,
        scopes: SCOPES,
        clientId: CLIENT_ID,
      }),
    ).rejects.toThrow("Missing required parameter: scope")
  })
})

describe("requestGoogleAccessToken", () => {
  const requestTokenAnswering = (
    answer: (config: google.accounts.oauth2.TokenClientConfig) => void,
  ) => {
    const initTokenClient = (
      config: google.accounts.oauth2.TokenClientConfig,
    ) => ({
      requestAccessToken: function openPopup() {
        answer(config)
      },
    })

    return requestGoogleAccessToken(
      { accounts: { oauth2: { initTokenClient } } },
      SCOPES,
      CLIENT_ID,
    )
  }

  it("resolves with Google's token", async () => {
    await expect(
      requestTokenAnswering(function grant(config) {
        config.callback(TOKEN_RESPONSE)
      }),
    ).resolves.toBe(TOKEN_RESPONSE)
  })

  it("cancels when the user closes the popup", async () => {
    await expect(
      requestTokenAnswering(function closePopup(config) {
        config.error_callback?.(POPUP_CLOSED)
      }),
    ).rejects.toBeInstanceOf(CancelError)
  })

  it("cancels when the user denies the consent screen", async () => {
    await expect(
      requestTokenAnswering(function deny(config) {
        config.callback({ ...TOKEN_RESPONSE, error: "access_denied" })
      }),
    ).rejects.toBeInstanceOf(CancelError)
  })

  it("asks to allow pop-ups when Google's window cannot open", async () => {
    await expect(
      requestTokenAnswering(function blockPopup(config) {
        config.error_callback?.(POPUP_BLOCKED)
      }),
    ).rejects.toThrow("Allow pop-ups for oboku")
  })
})
