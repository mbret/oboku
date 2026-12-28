import { t } from "@lingui/core/macro"
import { SIGNAL_RESET, signal } from "reactjrx"
import { CancelError } from "../../errors/errors.shared"
import { addSeconds } from "../../common/date/addSeconds"

/** A Drive access token, from Google's sign-in or minted from the user's Google connection. */
export type GoogleAccessToken = Pick<
  google.accounts.oauth2.TokenResponse,
  "access_token" | "expires_in" | "scope" | "token_type"
> & {
  created_at: number
}

export const googleAccessTokenSignal = signal<GoogleAccessToken | undefined>({})

export const clearGoogleAccessToken = () => {
  googleAccessTokenSignal.update(SIGNAL_RESET)
}

export const consentShownSignal = signal({
  default: false,
})

/** Google's answer when the user closes its consent screen with "Cancel". */
const ACCESS_DENIED_ERROR = "access_denied"

const toPopupError = (error: google.accounts.oauth2.ClientConfigError) => {
  if (error.type === "popup_closed") return new CancelError()

  if (error.type === "popup_failed_to_open") {
    return new Error(
      t`Google's window could not open. Allow pop-ups for oboku, then try again.`,
    )
  }

  return error
}

const toResponseError = ({
  error,
  error_description,
}: Pick<
  google.accounts.oauth2.TokenResponse,
  "error" | "error_description"
>) =>
  error === ACCESS_DENIED_ERROR
    ? new CancelError()
    : new Error(error_description || error)

/**
 * Opens Google's popup token flow. Closing the popup or cancelling the consent
 * screen rejects with a `CancelError`.
 */
export const requestGoogleAccessToken = async (
  gsi: {
    accounts: {
      oauth2: Pick<typeof google.accounts.oauth2, "initTokenClient">
    }
  },
  scopes: string[],
  clientId: string,
) => {
  return await new Promise<google.accounts.oauth2.TokenResponse>(
    (resolve, reject) => {
      /**
       * @see https://developers.google.com/identity/oauth2/web/reference/js-reference#google.accounts.oauth2.initTokenClient
       */
      const tokenClient = gsi.accounts.oauth2.initTokenClient({
        client_id: clientId,
        /**
         * In case user is using different google account, we
         * want to make sure he uses the right account.
         */
        prompt: "select_account",
        scope: scopes.join(" "),
        callback: function receiveTokenResponse(response) {
          if (response.error) {
            reject(toResponseError(response))

            return
          }

          resolve(response)
        },
        error_callback: function rejectPopupFailure(error) {
          reject(toPopupError(error))
        },
      })

      tokenClient.requestAccessToken({})
    },
  )
}

/**
 * Opens Google's popup code flow, whose code the API exchanges for a refresh
 * token. Closing the popup or cancelling the consent screen rejects with a
 * `CancelError`.
 *
 * @see https://developers.google.com/identity/oauth2/web/reference/js-reference#google.accounts.oauth2.initCodeClient
 */
export const requestGoogleAuthorizationCode = ({
  gsi,
  scopes,
  clientId,
}: {
  gsi: {
    accounts: {
      oauth2: Pick<typeof google.accounts.oauth2, "initCodeClient">
    }
  }
  scopes: string[]
  clientId: string
}) =>
  new Promise<string>(function requestCodeFromPopup(resolve, reject) {
    const codeClient = gsi.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope: scopes.join(" "),
      ux_mode: "popup",
      select_account: true,
      // Google's default adds every scope the account granted oboku before,
      // such as the full Drive scopes of versions before August 2025: the
      // refresh token would reach the whole Drive, and Google warns that the
      // app is unverified for them.
      include_granted_scopes: false,
      callback: function receiveCodeResponse(response) {
        if (response.error) {
          reject(toResponseError(response))

          return
        }

        resolve(response.code)
      },
      error_callback: function rejectPopupFailure(error) {
        reject(toPopupError(error))
      },
    })

    codeClient.requestCode()
  })

export const hasGrantedPermissions = (
  accessToken: Pick<GoogleAccessToken, "scope">,
  scopes: string[],
) => {
  const grantedScopes = accessToken.scope.split(" ")

  return scopes.every((scope) => grantedScopes.includes(scope))
}

export const getTokenExpirationDate = (accessToken: GoogleAccessToken) => {
  const expiresInSeconds = Number.parseInt(accessToken.expires_in, 10)

  return addSeconds(accessToken.created_at, expiresInSeconds)
}
