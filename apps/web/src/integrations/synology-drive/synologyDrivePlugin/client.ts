import {
  connectorsGetSynologyDriveItem,
  connectorsListSynologyDriveItems,
  connectorsSignInSynologyDrive,
  type SynologyDriveItemDto,
} from "@oboku/shared"
import {
  type SynologyDriveApiCredentials,
  type SynologyDriveBrowseItem,
  browseSynologyDriveItems as browseSynologyDriveItemsShared,
  buildApiUrls,
  buildSynologyDriveGetItemParams,
  buildSynologyDriveLoginParams,
  isSynologyDriveBrowseNodeId,
  mapSynologyDriveItemToBrowseItem,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  parseSynologyDriveLoginPayload,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveSession as SharedSynologyDriveSession,
  type SynologyDriveSessionAuth as SharedSynologyDriveSessionAuth,
} from "@oboku/synology"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import type { HttpApiClientWeb } from "../../../http"

type SynologyDriveStoredSessionAuth = Omit<
  SharedSynologyDriveSessionAuth,
  keyof SynologyDriveApiCredentials
>

export type SynologyDriveSession = Omit<SharedSynologyDriveSession, "auth"> & {
  auth: SynologyDriveStoredSessionAuth
  allowSelfSigned?: boolean
  /** oboku's server opened the session, and makes every request with it. */
  proxyThroughServer?: boolean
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

const requestJson = async <T>({
  baseUrl,
  endpoint = "entry.cgi",
  params,
  parse,
}: {
  baseUrl: string
  endpoint?: "auth.cgi" | "entry.cgi"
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
      const response = await fetch(url, {
        credentials: "omit",
        headers: {
          Accept: "application/json",
        },
      })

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

const toServerSessionBody = (session: SynologyDriveSession) => ({
  url: session.auth.baseUrl,
  sid: session.sid,
  allowSelfSigned: session.allowSelfSigned,
})

const isSynologyDriveBrowseItem = (
  item: SynologyDriveItemDto,
): item is SynologyDriveBrowseItem => isSynologyDriveBrowseNodeId(item.id)

/** Reads the item from the NAS, without oboku's server. */
export const getSynologyDriveBrowseItemFromNas = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyDriveSession
}) =>
  requestJson({
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParams({ fileId, session }),
    parse: (payload) =>
      mapSynologyDriveItemToBrowseItem(
        parseSynologyDriveGetItemPayload(payload),
      ),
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
  if (!session.proxyThroughServer) {
    return getSynologyDriveBrowseItemFromNas({ fileId, session })
  }

  const { data } = await connectorsGetSynologyDriveItem({
    client: httpClientApi.sdkClient,
    body: { ...toServerSessionBody(session), fileId },
  })

  return data
}

const signInFromBrowser = async ({
  url,
  username,
  password,
}: ConnectionParams) => {
  const { sid } = await requestJson({
    baseUrl: url,
    endpoint: "auth.cgi",
    params: buildSynologyDriveLoginParams({ baseUrl: url, username, password }),
    parse: parseSynologyDriveLoginPayload,
  })

  return sid
}

const signInThroughServer = async ({
  connection: { url, username, password, allowSelfSigned },
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}) => {
  const { data } = await connectorsSignInSynologyDrive({
    client: httpClientApi.sdkClient,
    body: {
      url,
      username,
      providerCredentials: { password },
      allowSelfSigned,
    },
  })

  return data.sid
}

export const signInSynologyDrive = async ({
  connection,
  httpClientApi,
}: {
  connection: ConnectionParams
  httpClientApi: HttpApiClientWeb
}): Promise<SynologyDriveSession> => {
  const sid = connection.proxyThroughServer
    ? await signInThroughServer({ connection, httpClientApi })
    : await signInFromBrowser(connection)

  return {
    auth: {
      baseUrl: connection.url,
      username: connection.username,
    },
    sid,
    allowSelfSigned: connection.allowSelfSigned,
    proxyThroughServer: connection.proxyThroughServer,
  }
}

const browseFromBrowser = ({
  nodeId,
  session,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveSession
}) =>
  browseSynologyDriveItemsShared({
    nodeId,
    requestPage: function requestListPage(params: URLSearchParams) {
      return requestJson({
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyDriveListPagePayload,
      })
    },
    session,
  })

const browseThroughServer = async ({
  httpClientApi,
  nodeId,
  session,
}: {
  httpClientApi: HttpApiClientWeb
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyDriveSession
}) => {
  const { data } = await connectorsListSynologyDriveItems({
    client: httpClientApi.sdkClient,
    body: { ...toServerSessionBody(session), nodeId },
  })

  return data.items.filter(isSynologyDriveBrowseItem)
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
  items: session.proxyThroughServer
    ? await browseThroughServer({ httpClientApi, nodeId, session })
    : await browseFromBrowser({ nodeId, session }),
})
