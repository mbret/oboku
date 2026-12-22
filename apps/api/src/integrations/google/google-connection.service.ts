import { Injectable } from "@nestjs/common"
import {
  GOOGLE_DRIVE_FILE_SCOPE,
  ObokuErrorCode,
  ObokuSharedError,
} from "@oboku/shared"
import { OAuth2Client } from "google-auth-library"
import {
  type InstanceConfig,
  InstanceConfigService,
} from "../../admin/instance-config/instance-config.service.js"
import { toGoogleApiFailure } from "./googleApiFailure.js"
import { isRecord } from "../../http/isRecord.js"
import { NotificationsService } from "../../notifications/notifications.service.js"
import {
  type ConnectionSource,
  SourceConnectionsService,
} from "../../source-connections/source-connections.service.js"
import type {
  GoogleAccessTokenResponseDto,
  GoogleConnectionDto,
} from "./google-connection.dto.js"

const GOOGLE_PROVIDER = "google" satisfies ConnectionSource

/** The redirect URI of a code from Google Identity Services' popup code flow. */
const POPUP_REDIRECT_URI = "postmessage"

/**
 * What Google answers for a code or refresh token it will never honour: wrong,
 * expired, revoked, or issued to another client (RFC 6749 §5.2). Every other
 * error, such as `unauthorized_client`, concerns the client's configuration
 * and every user's grant, so it never drops a connection.
 */
const INVALID_GRANT_ERROR = "invalid_grant"

/**
 * A minted access token is answered again until this long before it expires:
 * longer than the web app's `MINIMUM_TOKEN_VALIDITY_MS`, the 5 minutes it
 * wants left on the token it is given.
 */
const ACCESS_TOKEN_REUSE_MARGIN_MS = 10 * 60 * 1000

type GoogleOAuthClientOptions = { clientId: string; clientSecret: string }

type MintedAccessToken = {
  accessToken: string
  expiryDate: number
  scopes: string[]
}

const toAccessTokenResponse = ({
  accessToken,
  expiryDate,
  scopes,
}: MintedAccessToken): GoogleAccessTokenResponseDto => ({
  accessToken,
  expiresIn: Math.floor((expiryDate - Date.now()) / 1000),
  scopes,
})

/** The OAuth client a code is exchanged with, `null` until the admin sets its id and secret. */
const toGoogleOAuthClientOptions = ({
  googleClientId,
  googleClientSecret,
}: Pick<
  InstanceConfig,
  "googleClientId" | "googleClientSecret"
>): GoogleOAuthClientOptions | null =>
  googleClientId && googleClientSecret
    ? { clientId: googleClientId, clientSecret: googleClientSecret }
    : null

export const isGoogleConnectionConfigured = (
  config: Pick<InstanceConfig, "googleClientId" | "googleClientSecret">,
) => toGoogleOAuthClientOptions(config) !== null

/** The OAuth error in Google's answer to a refused exchange, such as `invalid_grant`. */
const toOAuthError = (error: unknown) => {
  const { body } = toGoogleApiFailure(error)
  const oauthError = isRecord(body) ? body.error : undefined

  return typeof oauthError === "string" ? oauthError : undefined
}

/**
 * Google's failure without gaxios's error, whose request config carries the
 * code or the refresh token the request sent.
 */
const createGoogleFailure = (
  operation: string,
  oauthError: string | undefined,
) => new Error(`${operation}: ${oauthError ?? "no OAuth error in the answer"}`)

/** Exchanges the code for Google's tokens. */
const exchangeCode = async (client: OAuth2Client, code: string) => {
  try {
    const { tokens } = await client.getToken(code)

    return tokens
  } catch (error) {
    const oauthError = toOAuthError(error)
    const isCodeRefused = oauthError === INVALID_GRANT_ERROR

    if (isCodeRefused) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CODE_REFUSED,
      )
    }

    throw createGoogleFailure(
      "The code exchange with Google failed",
      oauthError,
    )
  }
}

/** `null` once Google will never honour the refresh token again. */
const refreshAccessToken = async ({
  clientOptions,
  refreshToken,
}: {
  clientOptions: GoogleOAuthClientOptions
  refreshToken: string
}) => {
  const client = new OAuth2Client(clientOptions)

  client.setCredentials({ refresh_token: refreshToken })

  try {
    const { credentials } = await client.refreshAccessToken()

    return credentials
  } catch (error) {
    const oauthError = toOAuthError(error)
    const isRefreshTokenRefused = oauthError === INVALID_GRANT_ERROR

    if (isRefreshTokenRefused) return null

    throw createGoogleFailure(
      "Google refused to refresh the access token",
      oauthError,
    )
  }
}

/**
 * The account in the ID token, once verified. A failure is rethrown without
 * google-auth-library's error, whose message quotes the token or its payload.
 */
const verifyAccount = async ({
  client,
  idToken,
  audience,
}: {
  client: OAuth2Client
  idToken: string
  audience: string
}) => {
  try {
    const ticket = await client.verifyIdToken({ idToken, audience })

    return ticket.getPayload()
  } catch {
    throw new Error(
      "Google's ID token for the connected account did not verify",
    )
  }
}

/** The Google account whose Drive files the API reaches for a user. */
@Injectable()
export class GoogleConnectionService {
  /**
   * Each user's latest access token, or its mint in flight, in this process's
   * memory only. Connecting and disconnecting forget it once the stored
   * connection changed: a mint that starts before then reads the previous one.
   */
  private readonly accessTokens = new Map<number, Promise<MintedAccessToken>>()

  constructor(
    private readonly instanceConfigService: InstanceConfigService,
    private readonly sourceConnectionsService: SourceConnectionsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** A user connects one Google account for now; several are #996. */
  private async findConnection(userId: number) {
    const [latestConnection] = await this.sourceConnectionsService.list({
      userId,
      provider: GOOGLE_PROVIDER,
    })

    return latestConnection ?? null
  }

  private async disconnectEveryAccount(userId: number) {
    const connections = await this.sourceConnectionsService.list({
      userId,
      provider: GOOGLE_PROVIDER,
    })

    await Promise.all(
      connections.map((connection) =>
        this.sourceConnectionsService.disconnect(connection),
      ),
    )
  }

  async find(userId: number): Promise<GoogleConnectionDto | null> {
    const connection = await this.findConnection(userId)

    if (!connection) return null

    return {
      accountName: connection.accountName,
      connectedAt: connection.connectedAt.toISOString(),
    }
  }

  /**
   * Whether the API can reach the user's Drive, as far as it can tell without
   * asking Google: the instance can connect accounts, and the user's
   * connection holds credentials the API can still decrypt.
   */
  async isConnected(userId: number) {
    const isConfigured = isGoogleConnectionConfigured(
      this.instanceConfigService.getConfig().value,
    )
    const connection = isConfigured ? await this.findConnection(userId) : null
    const credentials = connection
      ? await this.sourceConnectionsService.getCredentials(connection)
      : null

    return credentials !== null
  }

  /**
   * Exchanges a code from Google's popup for a refresh token, with the client
   * the web app signs in with, and keeps it encrypted. Replaces the user's
   * previous Google connection.
   */
  async connect({ userId, code }: { userId: number; code: string }) {
    const clientOptions = toGoogleOAuthClientOptions(
      this.instanceConfigService.getConfig().value,
    )

    if (!clientOptions) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED,
      )
    }

    const client = new OAuth2Client({
      ...clientOptions,
      redirectUri: POPUP_REDIRECT_URI,
    })
    const tokens = await exchangeCode(client, code)
    const scopes = tokens.scope?.split(" ") ?? []
    const isDriveGranted = scopes.includes(GOOGLE_DRIVE_FILE_SCOPE)
    const openIdToken = tokens.id_token

    if (!isDriveGranted || !openIdToken) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED,
      )
    }

    const account = await verifyAccount({
      client,
      idToken: openIdToken,
      audience: clientOptions.clientId,
    })
    const grantedEmail = account?.email

    if (!account || !grantedEmail) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SCOPE_NOT_GRANTED,
      )
    }

    // Google issues a refresh token only with a user's first grant to oboku,
    // until it is revoked: the popup code flow cannot ask for consent again.
    if (!tokens.refresh_token) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NO_REFRESH_TOKEN,
      )
    }

    await this.sourceConnectionsService.connect({
      userId,
      provider: GOOGLE_PROVIDER,
      credentials: { refreshToken: tokens.refresh_token },
      accountId: account.sub,
      accountName: grantedEmail,
      scopes,
      replacesOtherAccounts: true,
    })
    this.accessTokens.delete(userId)

    return this.find(userId)
  }

  /**
   * An access token for the user's Drive: the latest one minted until shortly
   * before it expires, else a new one. Calls made while a token is minted
   * share it, or its failure. A kept token that is the `refusedAccessToken`,
   * which Google refused, is replaced by a new mint.
   */
  async mintAccessToken(
    userId: number,
    { refusedAccessToken }: { refusedAccessToken?: string } = {},
  ): Promise<GoogleAccessTokenResponseDto> {
    const token = await this.findOrMintAccessToken({
      userId,
      refusedAccessToken,
    })

    return toAccessTokenResponse(token)
  }

  private async findOrMintAccessToken({
    userId,
    refusedAccessToken,
  }: {
    userId: number
    refusedAccessToken: string | undefined
  }): Promise<MintedAccessToken> {
    const keptToken = this.accessTokens.get(userId)

    if (!keptToken) return this.startAccessTokenMint(userId)

    const token = await keptToken
    const isTokenReusable =
      token.accessToken !== refusedAccessToken &&
      token.expiryDate - ACCESS_TOKEN_REUSE_MARGIN_MS > Date.now()

    if (isTokenReusable) return token

    this.forgetAccessToken(userId, keptToken)

    return this.findOrMintAccessToken({ userId, refusedAccessToken })
  }

  private startAccessTokenMint(userId: number) {
    const forgetFailedMint = (error: unknown) => {
      this.forgetAccessToken(userId, mint)

      throw error
    }
    const mint = this.mintFromStoredRefreshToken(userId).catch(forgetFailedMint)
    const forgetMint = () => this.forgetAccessToken(userId, mint)
    const forgetMintWhenNoLongerReusable = ({
      expiryDate,
    }: MintedAccessToken) => {
      const reuseWindowLeftMs =
        expiryDate - ACCESS_TOKEN_REUSE_MARGIN_MS - Date.now()

      setTimeout(forgetMint, Math.max(0, reuseWindowLeftMs)).unref()
    }
    const ignoreFailedMint = () => {}

    this.accessTokens.set(userId, mint)
    mint.then(forgetMintWhenNoLongerReusable, ignoreFailedMint)

    return mint
  }

  /** Forgets the user's kept token, unless another one replaced it since. */
  private forgetAccessToken(userId: number, token: Promise<MintedAccessToken>) {
    const isTokenStillKept = this.accessTokens.get(userId) === token

    if (isTokenStillKept) this.accessTokens.delete(userId)
  }

  /**
   * Mints an access token from the stored refresh token. A connection whose
   * refresh token Google refuses, or whose credentials no longer decrypt, is
   * lost: it is deleted, and the user connects again. If the user connected
   * again while Google refused the previous connection, it mints from the
   * newer one instead.
   */
  private async mintFromStoredRefreshToken(
    userId: number,
  ): Promise<MintedAccessToken> {
    const clientOptions = toGoogleOAuthClientOptions(
      this.instanceConfigService.getConfig().value,
    )

    if (!clientOptions) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED,
      )
    }

    const connection = await this.findConnection(userId)

    if (!connection) {
      throw new ObokuSharedError(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND,
      )
    }

    const credentials =
      await this.sourceConnectionsService.getCredentials(connection)
    const tokens =
      credentials &&
      (await refreshAccessToken({
        clientOptions,
        refreshToken: credentials.refreshToken,
      }))

    if (!tokens) {
      const isLostConnectionDeleted =
        await this.sourceConnectionsService.disconnectIfUnchanged(connection)

      if (isLostConnectionDeleted) {
        const isRefusedByGoogle = credentials !== null

        if (isRefusedByGoogle) {
          await this.notificationsService.sendConnectionLostNotification({
            userId,
            source: GOOGLE_PROVIDER,
          })
        }

        throw new ObokuSharedError(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST,
        )
      }

      const latestConnection = await this.findConnection(userId)

      if (!latestConnection) {
        throw new ObokuSharedError(
          ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND,
        )
      }

      const isConnectedAgainSince =
        latestConnection.updatedAt.getTime() > connection.updatedAt.getTime()

      if (isConnectedAgainSince) return this.mintFromStoredRefreshToken(userId)

      throw new ObokuSharedError(ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST)
    }

    const { access_token: accessToken, expiry_date: expiryDate, scope } = tokens

    if (!accessToken || !expiryDate) {
      throw new Error(
        "Google's refresh answer lacks the access token or its expiry",
      )
    }

    return {
      accessToken,
      expiryDate,
      scopes: scope?.split(" ") ?? connection.scopes,
    }
  }

  /**
   * Deletes the stored refresh token. Google keeps oboku's grant, so the
   * browser's sign-in and the user's picked files keep working.
   */
  async disconnect(userId: number) {
    await this.disconnectEveryAccount(userId)
    this.accessTokens.delete(userId)
  }
}
