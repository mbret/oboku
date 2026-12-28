import { t } from "@lingui/core/macro"
import { type ConnectorLoginDto, ObokuErrorCode } from "@oboku/shared"
import {
  buildApiUrls,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  type SynologyApiCredentials,
  type SynologyApiEndpoint,
  type SynologySessionAuth,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { hasApiErrorCode } from "../../../errors/errors.shared"

type SynologyStoredSessionAuth = Omit<
  SynologySessionAuth,
  keyof SynologyApiCredentials
>

/** A DSM session that the app opened for a connector. */
export type SynologyConnectorSession = {
  auth: SynologyStoredSessionAuth
  sid: string
  /**
   * True when oboku's server opened the session. DSM can tie a session to the
   * address that signed in, so it then works only through the server.
   */
  proxyThroughServer: boolean
  allowSelfSigned?: boolean
}

/**
 * The NAS refused the session: it answered 401 or 403, or oboku's server says
 * that it ended the session. `status` is the status of the NAS's answer, when
 * the browser read it.
 */
export class SynologyAuthenticationError extends Error {
  constructor(public readonly status?: number) {
    super(
      status
        ? `Synology request failed with status ${status}`
        : "The Synology NAS refused the session",
    )
    this.name = "SynologyAuthenticationError"
  }
}

export const isSynologyAuthenticationError = (
  error: unknown,
): error is SynologyAuthenticationError =>
  error instanceof SynologyAuthenticationError

const toStatusError = (status: number) =>
  new Error(t`The Synology NAS answered with the status ${status}.`)

export const isSessionRefusedStatus = (status: number | undefined) =>
  status === 401 || status === 403

/**
 * oboku's server answers a read with `ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED`
 * when the NAS ended the session, so a proxied read fails as a direct one does.
 */
export function throwAsDirectReadFailure(error: unknown): never {
  const isSessionRefused = hasApiErrorCode(
    error,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  )

  throw isSessionRefused ? new SynologyAuthenticationError() : error
}

/** The session as the Synology routes of oboku's server take it. */
export const toServerSession = ({
  auth,
  sid,
  allowSelfSigned,
}: SynologyConnectorSession) => ({ url: auth.baseUrl, sid, allowSelfSigned })

/**
 * The parsed answer of DSM to `params`, from the first API address of
 * `baseUrl` that answers other than 404.
 */
export const requestSynologyJson = async <T>({
  baseUrl,
  endpoint = "entry.cgi",
  params,
  parse,
}: {
  baseUrl: string
  endpoint?: SynologyApiEndpoint
  params: URLSearchParams
  parse: (payload: unknown) => T
}) =>
  requestFirstAnsweringSynologyApiAddress<URL, T>({
    urls: buildApiUrls(baseUrl, endpoint),
    request: async function requestApiAddress(url) {
      /**
       * We intentionally serialize Synology params into the URL for the browser
       * flow because the shared helpers model the request shape we have validated
       * against target NAS instances.
       *
       * This includes:
       * - `passwd` during login
       * - `_sid` on authenticated follow-up requests
       *
       * This is not ideal from a secrecy perspective, but we should not switch
       * transport shape speculatively. If we later confirm a body-based or
       * header-based contract for these DSM endpoints, this is one of the places
       * that should be updated together with `packages/synology/src/dsm.ts`.
       */
      url.search = params.toString()

      let response: Response

      try {
        response = await fetch(url, {
          credentials: "omit",
          headers: {
            Accept: "application/json",
          },
        })
      } catch (error) {
        const isUnreachable = error instanceof TypeError

        if (!isUnreachable) throw error

        return {
          type: "unreachable",
          error: new Error(
            t`The browser could not reach your Synology NAS directly. Check the NAS URL, HTTPS certificate trust, and CORS configuration.`,
          ),
        }
      }

      if (response.ok) {
        return { type: "answered", value: parse(await response.json()) }
      }

      if (isSessionRefusedStatus(response.status)) {
        throw new SynologyAuthenticationError(response.status)
      }

      if (response.status === 404) return { type: "not-found" }

      throw toStatusError(response.status)
    },
    toNotFoundError: () => toStatusError(404),
  })

/**
 * Signs in to the NAS of `connection` with `loginParams`, the parameters of a
 * DSM sign-in to one session name: through `signInThroughServer` when the
 * connection uses oboku's server as a proxy, else from the browser.
 */
export const signInSynology = async ({
  connection: {
    url,
    username,
    password,
    allowSelfSigned,
    proxyThroughServer = false,
  },
  loginParams,
  signInThroughServer,
}: {
  connection: ConnectionParams
  loginParams: URLSearchParams
  signInThroughServer: (body: ConnectorLoginDto) => Promise<{ sid: string }>
}): Promise<SynologyConnectorSession> => {
  const { sid } = proxyThroughServer
    ? await signInThroughServer({
        url,
        username,
        providerCredentials: { password },
        allowSelfSigned,
      })
    : await requestSynologyJson({
        baseUrl: url,
        endpoint: "auth.cgi",
        params: loginParams,
        parse: parseSynologyLoginPayload,
      })

  return {
    auth: { baseUrl: url, username },
    sid,
    proxyThroughServer,
    allowSelfSigned,
  }
}
