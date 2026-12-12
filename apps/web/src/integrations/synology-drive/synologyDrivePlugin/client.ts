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
import { hasApiErrorCode } from "../../../errors/errors.shared"
import type { HttpApiClientWeb } from "../../../http"

type SynologyDriveStoredSessionAuth = Omit<
  SharedSynologyDriveSessionAuth,
  keyof SynologyDriveApiCredentials
>

export type SynologyDriveSession = Omit<SharedSynologyDriveSession, "auth"> & {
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

type GetFromNas = (url: URL) => Promise<Response>

const getFromBrowser: GetFromNas = (url) =>
  fetch(url, {
    credentials: "omit",
    headers: {
      Accept: "application/json",
    },
  })

const toNasAnswer = (error: unknown) => {
  if (hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)) {
    return new Response(null, { status: 404 })
  }

  if (
    hasApiErrorCode(
      error,
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
    )
  ) {
    return new Response(null, { status: 401 })
  }

  throw error
}

export const createGetFromNas = ({
  allowSelfSigned,
  httpClientApi,
  proxyThroughServer,
}: {
  allowSelfSigned?: boolean
  httpClientApi: HttpApiClientWeb
  proxyThroughServer?: boolean
}): GetFromNas => {
  if (!proxyThroughServer) return getFromBrowser

  return async function getThroughServer(url) {
    try {
      const { response } = await connectorsProxy({
        client: httpClientApi.sdkClient,
        body: { url: url.toString(), allowSelfSigned },
        parseAs: "stream",
      })

      return response
    } catch (error) {
      return toNasAnswer(error)
    }
  }
}

const requestJson = async <T>({
  baseUrl,
  endpoint = "entry.cgi",
  getFromNas,
  params,
  parse,
}: {
  baseUrl: string
  endpoint?: "auth.cgi" | "entry.cgi"
  getFromNas: GetFromNas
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
      const response = await getFromNas(url)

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
  session,
}: {
  fileId: string
  session: SynologyDriveSession
}) =>
  requestJson({
    baseUrl: session.auth.baseUrl,
    getFromNas: getFromBrowser,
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

export const signInSynologyDrive = async (
  auth: SharedSynologyDriveSessionAuth,
  getFromNas = getFromBrowser,
): Promise<SynologyDriveSession> => {
  const { sid } = await requestJson({
    baseUrl: auth.baseUrl,
    endpoint: "auth.cgi",
    getFromNas,
    params: buildSynologyDriveLoginParams(auth),
    parse: parseSynologyDriveLoginPayload,
  })

  return {
    auth: {
      baseUrl: auth.baseUrl,
      username: auth.username,
    },
    sid,
  }
}

export const browseSynologyDrive = async ({
  nodeId,
  session,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveSession
}) => ({
  items: await browseSynologyDriveItemsShared({
    nodeId,
    requestPage: (params: URLSearchParams) =>
      requestJson({
        baseUrl: session.auth.baseUrl,
        getFromNas: getFromBrowser,
        params,
        parse: parseSynologyDriveListPagePayload,
      }),
    session: toSharedSynologyDriveSession(session),
  }),
})
