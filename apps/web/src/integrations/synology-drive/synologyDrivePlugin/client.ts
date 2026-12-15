import {
  ObokuErrorCode,
  synologyDriveGetFile,
  synologyDriveListFiles,
  synologyDriveSignIn,
  type SynologyDriveBrowseItemDto,
} from "@oboku/shared"
import {
  type SynologyApiCredentials,
  browseSynologyDriveItems as browseSynologyDriveItemsShared,
  buildApiUrls,
  buildSynologyDriveGetItemParams as buildSynologyDriveGetItemParamsShared,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls as getSynologyDriveDownloadUrlsShared,
  isSynologyDriveBrowseNodeId,
  mapSynologyDriveItemToBrowseItem,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  parseSynologyLoginPayload,
  requestFirstAnsweringSynologyApiAddress,
  type SynologyApiEndpoint,
  type SynologyDriveBrowseItem,
  type SynologyDriveBrowseNodeId,
  type SynologySessionAuth,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { hasApiErrorCode } from "../../../errors/errors.shared"
import type { HttpApiClientWeb } from "../../../http"

type SynologyDriveStoredSessionAuth = Omit<
  SynologySessionAuth,
  keyof SynologyApiCredentials
>

export type SynologyDriveSession = {
  auth: SynologyDriveStoredSessionAuth
  sid: string
  /**
   * True when oboku's server opened the session. DSM can tie a session to the
   * address that signed in, so it then works only through the server.
   */
  proxyThroughServer: boolean
  allowSelfSigned?: boolean
  connectorId?: string
  createdAt?: string
  passwordAsSecretId?: string
}

/**
 * The NAS refused the session: it answered 401 or 403, or oboku's server says
 * that it ended the session. `status` is the status of the NAS's answer, when
 * the browser read it.
 */
export class SynologyDriveAuthenticationError extends Error {
  constructor(public readonly status?: number) {
    super(
      status
        ? `Synology Drive request failed with status ${status}`
        : "Synology Drive refused the session",
    )
    this.name = "SynologyDriveAuthenticationError"
  }
}

export const isSynologyDriveAuthenticationError = (
  error: unknown,
): error is SynologyDriveAuthenticationError =>
  error instanceof SynologyDriveAuthenticationError

/**
 * oboku's server answers a read with `ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED`
 * when the NAS ended the session, so a proxied read fails as a direct one does.
 */
function throwAsDirectReadFailure(error: unknown): never {
  const isSessionRefused = hasApiErrorCode(
    error,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  )

  throw isSessionRefused ? new SynologyDriveAuthenticationError() : error
}

/** The session as the Synology Drive routes of oboku's server take it. */
export const toServerSession = ({
  auth,
  sid,
  allowSelfSigned,
}: SynologyDriveSession) => ({ url: auth.baseUrl, sid, allowSelfSigned })

const toSynologyDriveBrowseItem = (
  item: SynologyDriveBrowseItemDto,
): SynologyDriveBrowseItem => {
  const { id } = item

  if (!isSynologyDriveBrowseNodeId(id)) {
    throw new Error(`Synology Drive item ${id} has an unknown id`)
  }

  return { ...item, id }
}

const requestJson = async <T>({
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
       * header-based contract for these Synology Drive endpoints, this is one of
       * the places that should be updated together with
       * `packages/synology/src/dsm.ts`.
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
            "The browser could not reach your Synology NAS directly. Check the NAS URL, HTTPS certificate trust, and CORS configuration.",
          ),
        }
      }

      if (response.ok) {
        return { type: "answered", value: parse(await response.json()) }
      }

      if (response.status === 401 || response.status === 403) {
        throw new SynologyDriveAuthenticationError(response.status)
      }

      if (response.status === 404) return { type: "not-found" }

      throw new Error(
        `Synology Drive request failed with status ${response.status}`,
      )
    },
    toNotFoundError: () =>
      new Error("Synology Drive request failed with status 404"),
  })

export const getSynologyDriveBrowseItem = async ({
  fileId,
  httpClientApi,
  session,
}: {
  fileId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyDriveGetFile({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), fileId },
    }).catch(throwAsDirectReadFailure)

    return toSynologyDriveBrowseItem(data)
  }

  return requestJson({
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParamsShared({ fileId, session }),
    parse: (payload) =>
      mapSynologyDriveItemToBrowseItem(
        parseSynologyDriveGetItemPayload(payload),
      ),
  })
}

export const getSynologyDriveDownloadUrls = ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveSession
}) => getSynologyDriveDownloadUrlsShared({ fileId, session })

/**
 * Signs in to the NAS of `connection`: from oboku's server when the
 * connection uses it as a proxy, else from the browser.
 */
export const signInSynologyDrive = async ({
  connection: {
    url,
    username,
    password,
    allowSelfSigned,
    proxyThroughServer = false,
  },
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}): Promise<SynologyDriveSession> => {
  const { sid } = proxyThroughServer
    ? (
        await synologyDriveSignIn({
          client: httpClientApi.sdkClient,
          body: {
            url,
            username,
            providerCredentials: { password },
            allowSelfSigned,
          },
        })
      ).data
    : await requestJson({
        baseUrl: url,
        endpoint: "auth.cgi",
        params: buildSynologyDriveLoginParams({
          baseUrl: url,
          password,
          username,
        }),
        parse: parseSynologyLoginPayload,
      })

  return {
    auth: { baseUrl: url, username },
    sid,
    proxyThroughServer,
    allowSelfSigned,
  }
}

export const browseSynologyDrive = async ({
  httpClientApi,
  nodeId,
  session,
}: {
  httpClientApi: HttpApiClientWeb
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveSession
}) => {
  if (session.proxyThroughServer) {
    const { data } = await synologyDriveListFiles({
      client: httpClientApi.sdkClient,
      body: { ...toServerSession(session), nodeId },
    }).catch(throwAsDirectReadFailure)

    return { items: data.items.map(toSynologyDriveBrowseItem) }
  }

  return {
    items: await browseSynologyDriveItemsShared({
      nodeId,
      requestPage: (params: URLSearchParams) =>
        requestJson({
          baseUrl: session.auth.baseUrl,
          params,
          parse: parseSynologyDriveListPagePayload,
        }),
      session,
    }),
  }
}
