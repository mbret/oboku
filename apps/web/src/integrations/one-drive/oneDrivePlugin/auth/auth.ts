import { t } from "@lingui/core/macro"
import {
  type AccountInfo,
  BrowserAuthErrorCodes,
  BrowserCacheLocation,
  EventType,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AuthenticationResult,
} from "@azure/msal-browser"
import {
  isMicrosoftConsumerAccount,
  type OneDriveApiCredentials,
} from "@oboku/shared"
import { signal } from "reactjrx"
import {
  ONE_DRIVE_CONSUMER_AUTHORITY,
  ONE_DRIVE_GRAPH_SCOPES,
} from "../constants"
import { CancelError } from "../../../../errors/errors.shared"
import { acquireOneDriveTokenInteractive } from "./acquireOneDriveTokenInteractive"
import { Logger } from "../../../../debug/logger.shared"
import { microsoftAuthCallbackPath } from "../../../plugins/common/authCallbackEntrypoints.shared"
import { hasMinimumValidityLeft } from "../../../plugins/common/tokenValidity"

export const msalAccountSignal = signal<AccountInfo | undefined>({})

type OneDriveClientConfig = { clientId: string; authority?: string }

let clientPromise: Promise<PublicClientApplication> | undefined
let oneDriveClientConfig: OneDriveClientConfig | undefined

const MULTIPLE_MICROSOFT_ACCOUNTS_ERROR =
  "Multiple Microsoft accounts were found. Please clear the OneDrive session from the OneDrive integration page and sign in again."

function hasAmbiguousAccounts(client: PublicClientApplication) {
  return client.getAllAccounts().length > 1
}

function assertNoAmbiguousAccounts(client: PublicClientApplication) {
  if (hasAmbiguousAccounts(client)) {
    throw new Error(MULTIPLE_MICROSOFT_ACCOUNTS_ERROR)
  }
}

function syncAccountFromClient(client: PublicClientApplication) {
  const account = resolveOneDriveAccount(client)

  msalAccountSignal.next(account ?? undefined)
}

async function initializeOneDriveClient({
  clientId,
  authority,
}: OneDriveClientConfig) {
  const redirectUri = new URL(
    microsoftAuthCallbackPath,
    window.location.origin,
  ).toString()

  const client = new PublicClientApplication({
    auth: {
      authority,
      clientId,
      redirectUri,
    },
    cache: {
      cacheLocation: BrowserCacheLocation.LocalStorage,
    },
  })

  await client.initialize()
  await client.handleRedirectPromise()

  client.addEventCallback(
    () => syncAccountFromClient(client),
    [
      EventType.LOGIN_SUCCESS,
      EventType.ACQUIRE_TOKEN_SUCCESS,
      EventType.LOGOUT_SUCCESS,
    ],
  )

  syncAccountFromClient(client)

  return client
}

async function getOneDriveClient() {
  if (clientPromise) {
    return clientPromise
  }

  if (!oneDriveClientConfig) {
    throw new Error(
      t`OneDrive is not configured. Register the application client ID in admin first.`,
    )
  }

  clientPromise = initializeOneDriveClient(oneDriveClientConfig).catch(
    (error: unknown) => {
      clientPromise = undefined

      throw error
    },
  )

  return clientPromise
}

export function resolveOneDriveAccount(client: PublicClientApplication) {
  return client.getAllAccounts()[0] ?? null
}

async function tryAcquireOneDriveTokenSilently({
  authority,
  client,
  forceRefresh = false,
  scopes,
}: {
  authority?: string
  client: PublicClientApplication
  forceRefresh?: boolean
  scopes: string[]
}) {
  const account = resolveOneDriveAccount(client)

  if (!account) {
    return undefined
  }

  try {
    return await client.acquireTokenSilent({
      account,
      authority,
      forceRefresh,
      scopes,
    })
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) {
      return undefined
    }

    throw error
  }
}

function isOneDrivePopupCancelledError(error: unknown) {
  if (!error || typeof error !== "object" || !("errorCode" in error)) {
    return false
  }

  const { errorCode } = error

  return (
    errorCode === BrowserAuthErrorCodes.interactionInProgressCancelled ||
    errorCode === BrowserAuthErrorCodes.userCancelled
  )
}

function resolveAuthorityForAccount(
  client: PublicClientApplication,
  explicitAuthority: string | undefined,
) {
  if (explicitAuthority) return explicitAuthority

  const account = resolveOneDriveAccount(client)

  return account && isMicrosoftConsumerAccount(account)
    ? ONE_DRIVE_CONSUMER_AUTHORITY
    : undefined
}

type MicrosoftAccessTokenRequest = {
  authority?: string
  forceRefresh?: boolean
  interaction?: "allow-interactive" | "interactive-only" | "silent-only"
  minimumValidityMs?: number
  requestPopup?: () => Promise<boolean>
  scopes: string[]
}

export async function requestMicrosoftAccessToken({
  authority,
  forceRefresh = false,
  interaction = "allow-interactive",
  minimumValidityMs = 0,
  requestPopup,
  scopes,
}: MicrosoftAccessTokenRequest): Promise<AuthenticationResult> {
  const client = await getOneDriveClient()

  assertNoAmbiguousAccounts(client)

  const effectiveAuthority = resolveAuthorityForAccount(client, authority)

  try {
    if (interaction !== "interactive-only") {
      const silentResult = await tryAcquireOneDriveTokenSilently({
        authority: effectiveAuthority,
        client,
        forceRefresh,
        scopes,
      })

      if (silentResult) {
        if (
          hasMinimumValidityLeft({
            expiresAt: silentResult.expiresOn,
            minimumValidityMs,
          })
        ) {
          return silentResult
        }

        if (!forceRefresh) {
          return requestMicrosoftAccessToken({
            authority,
            forceRefresh: true,
            interaction,
            minimumValidityMs,
            requestPopup,
            scopes,
          })
        }
      }
    }

    if (interaction === "silent-only") {
      throw new CancelError()
    }

    const result = await acquireOneDriveTokenInteractive({
      // "interactive-only" skips the silent branch, but it should still
      // preserve the current account when one is already cached. Otherwise a
      // forced account picker can leave MSAL with multiple cached accounts and
      // make the OneDrive plugin unusable until the session is cleared.
      account: resolveOneDriveAccount(client),
      authority: effectiveAuthority,
      client,
      requestPopup,
      scopes,
    })

    if (
      !hasMinimumValidityLeft({
        expiresAt: result.expiresOn,
        minimumValidityMs,
      })
    ) {
      throw new Error(
        t`OneDrive did not return an access token with enough time left.`,
      )
    }

    return result
  } catch (error) {
    if (isOneDrivePopupCancelledError(error)) {
      throw new CancelError()
    }

    throw error
  }
}

export async function requestOneDriveSourceCredentials(
  options: Omit<MicrosoftAccessTokenRequest, "authority" | "scopes"> = {},
): Promise<OneDriveApiCredentials> {
  const authResult = await requestMicrosoftAccessToken({
    ...options,
    scopes: ONE_DRIVE_GRAPH_SCOPES,
  })

  return {
    accessToken: authResult.accessToken,
    expiresAt: authResult.expiresOn?.getTime() ?? null,
  }
}

export async function initializeOneDriveSession({
  clientId,
  authority,
}: {
  clientId?: string
  authority?: string
}) {
  if (!clientId) {
    return
  }

  oneDriveClientConfig = { clientId, authority }

  try {
    await getOneDriveClient()
  } catch (error) {
    Logger.error(error)
  }
}

export async function clearOneDriveSession() {
  const pending = clientPromise
  clientPromise = undefined

  if (!oneDriveClientConfig || !pending) {
    msalAccountSignal.next(undefined)
    return
  }

  try {
    const client = await pending
    await client.clearCache()
  } catch (error) {
    Logger.error("Error clearing OneDrive session", error)
  }

  msalAccountSignal.next(undefined)
}
