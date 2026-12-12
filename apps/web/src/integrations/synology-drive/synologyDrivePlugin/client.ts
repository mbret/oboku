import { connectorsProxy, ObokuErrorCode } from "@oboku/shared"
import {
  type SynologyDriveApiCredentials,
  browseSynologyDriveItems as browseSynologyDriveItemsShared,
  buildApiUrls,
  buildSynologyDriveGetItemParams as buildSynologyDriveGetItemParamsShared,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls as getSynologyDriveDownloadUrlsShared,
  mapSynologyDriveItemToBrowseItem,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  parseSynologyDriveLoginPayload,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveSession as SharedSynologyDriveSession,
  type SynologyDriveSessionAuth as SharedSynologyDriveSessionAuth,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { hasApiErrorCode } from "../../../errors/errors.shared"
import type { HttpApiClientWeb } from "../../../http"

type SynologyDriveStoredSessionAuth = Omit<
  SharedSynologyDriveSessionAuth,
  keyof SynologyDriveApiCredentials
>

export type SynologyDriveConnection = Pick<
  ConnectionParams,
  "allowSelfSigned" | "proxyThroughServer"
>

export type SynologyDriveSession = Omit<SharedSynologyDriveSession, "auth"> &
  SynologyDriveConnection & {
    auth: SynologyDriveStoredSessionAuth
    connectorId?: string
    createdAt?: string
    passwordAsSecretId?: string
  }

export class SynologyDriveAuthenticationError extends Error {
  constructor(public readonly status: number) {
    super(`Synology Drive request failed with status ${status}`)
    this.name = "SynologyDriveAuthenticationError"
  }
}

export const isSynologyDriveAuthenticationError = (
  error: unknown,
): error is SynologyDriveAuthenticationError =>
  error instanceof SynologyDriveAuthenticationError

const toSharedSynologyDriveSession = (
  session: SynologyDriveSession,
): SharedSynologyDriveSession => ({
  // The shared helpers only use baseUrl + sid after login; keep password redacted.
  auth: {
    ...session.auth,
    password: "",
  },
  sid: session.sid,
})

export const getThroughServer = async ({
  allowSelfSigned,
  httpClientApi,
  signal,
  url,
}: {
  allowSelfSigned?: boolean
  httpClientApi: HttpApiClientWeb
  signal?: AbortSignal
  url: URL | string
}) => {
  const { response } = await connectorsProxy({
    client: httpClientApi.sdkClient,
    body: { url: url.toString(), allowSelfSigned },
    parseAs: "stream",
    signal,
  })

  return response
}

export const isNotFoundThroughServer = (error: unknown) =>
  hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)

const isRefusedThroughServer = (error: unknown) =>
  hasApiErrorCode(
    error,
    ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
  )

const toNasAnswer = (error: unknown) => {
  if (isNotFoundThroughServer(error)) return new Response(null, { status: 404 })

  if (isRefusedThroughServer(error)) return new Response(null, { status: 401 })

  throw error
}

const getFromNas = ({
  connection,
  httpClientApi,
  url,
}: {
  connection: SynologyDriveConnection
  httpClientApi: HttpApiClientWeb
  url: URL
}) =>
  connection.proxyThroughServer
    ? getThroughServer({
        allowSelfSigned: connection.allowSelfSigned,
        httpClientApi,
        url,
      }).catch(toNasAnswer)
    : fetch(url, {
        credentials: "omit",
        headers: {
          Accept: "application/json",
        },
      })

const requestJson = async <T>({
  baseUrl,
  connection,
  endpoint = "entry.cgi",
  httpClientApi,
  params,
  parse,
}: {
  baseUrl: string
  connection: SynologyDriveConnection
  endpoint?: "auth.cgi" | "entry.cgi"
  httpClientApi: HttpApiClientWeb
  params: URLSearchParams
  parse: (payload: unknown) => T
}) => {
  const urls = buildApiUrls(baseUrl, endpoint)
  let lastResponse: Response | undefined
  let lastError: Error | undefined

  for (const url of urls) {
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
     * `packages/synology/src/client.ts`.
     */
    url.search = params.toString()

    try {
      const response = await getFromNas({ connection, httpClientApi, url })

      lastResponse = response

      if (response.ok) {
        return parse(await response.json())
      }

      if (response.status === 401 || response.status === 403) {
        throw new SynologyDriveAuthenticationError(response.status)
      }

      if (response.status !== 404) {
        throw new Error(
          `Synology Drive request failed with status ${response.status}`,
        )
      }
    } catch (error) {
      if (error instanceof Error && error.name === "TypeError") {
        lastError = new Error(
          "The browser could not reach your Synology NAS directly. Check the NAS URL, HTTPS certificate trust, and CORS configuration.",
        )
        continue
      }

      throw error
    }
  }

  if (lastError) {
    throw lastError
  }

  throw new Error(
    `Synology Drive request failed with status ${lastResponse?.status ?? "unknown"}`,
  )
}

export const getSynologyDriveBrowseItem = async ({
  fileId,
  httpClientApi,
  session,
}: {
  fileId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession
}) =>
  requestJson({
    baseUrl: session.auth.baseUrl,
    connection: session,
    httpClientApi,
    params: buildSynologyDriveGetItemParamsShared({
      fileId,
      session: toSharedSynologyDriveSession(session),
    }),
    parse: (payload) =>
      mapSynologyDriveItemToBrowseItem(
        parseSynologyDriveGetItemPayload(payload),
      ),
  })

export const getSynologyDriveDownloadUrls = ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveSession
}) =>
  getSynologyDriveDownloadUrlsShared({
    fileId,
    session: toSharedSynologyDriveSession(session),
  })

export const signInSynologyDrive = async ({
  connection: { url, username, password, allowSelfSigned, proxyThroughServer },
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}): Promise<SynologyDriveSession> => {
  const auth: SharedSynologyDriveSessionAuth = {
    baseUrl: url,
    password,
    username,
  }
  const connection = { allowSelfSigned, proxyThroughServer }
  const { sid } = await requestJson({
    baseUrl: auth.baseUrl,
    connection,
    endpoint: "auth.cgi",
    httpClientApi,
    params: buildSynologyDriveLoginParams(auth),
    parse: parseSynologyDriveLoginPayload,
  })

  return {
    auth: {
      baseUrl: auth.baseUrl,
      username: auth.username,
    },
    sid,
    ...connection,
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
}) => ({
  items: await browseSynologyDriveItemsShared({
    nodeId,
    requestPage: (params: URLSearchParams) =>
      requestJson({
        baseUrl: session.auth.baseUrl,
        connection: session,
        httpClientApi,
        params,
        parse: parseSynologyDriveListPagePayload,
      }),
    session: toSharedSynologyDriveSession(session),
  }),
})
