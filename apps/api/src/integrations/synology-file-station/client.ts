import {
  browseSynologyFileStationItems,
  buildSynologyFileStationGetInfoParams,
  buildSynologyFileStationLoginParams,
  getSynologyFileStationDownloadUrls,
  mapSynologyFileStationItemToBrowseItem,
  mapSynologyFileStationItemToMetadata,
  parseSynologyFileStationGetInfoPayload,
  parseSynologyFileStationListPagePayload,
  type SynologyApiCredentials,
  type SynologySessionAuth,
} from "@oboku/synology"
import {
  downloadSynologyStream,
  requestSynologyJson,
  signInSynology,
  type SynologyRequestSession,
  throwItemReadFailure,
} from "../synology/dsmRequests.js"

export const signInSynologyFileStation = async (
  auth: SynologySessionAuth,
  options?: { allowSelfSigned?: boolean; signal?: AbortSignal },
) =>
  signInSynology({
    auth,
    loginParams: buildSynologyFileStationLoginParams(auth),
    allowSelfSigned: options?.allowSelfSigned,
    signal: options?.signal,
  })

export const getSynologyFileStationSession = async ({
  connector,
  providerCredentials,
}: {
  connector: { allowSelfSigned?: boolean; url: string; username: string }
  providerCredentials: SynologyApiCredentials
}) =>
  signInSynologyFileStation(
    {
      ...providerCredentials,
      baseUrl: connector.url,
      username: connector.username,
    },
    { allowSelfSigned: connector.allowSelfSigned },
  )

const getSynologyFileStationItem = async ({
  path,
  session,
  signal,
}: {
  path: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  requestSynologyJson({
    allowSelfSigned: session.allowSelfSigned,
    baseUrl: session.auth.baseUrl,
    params: buildSynologyFileStationGetInfoParams({ path, session }),
    parse: parseSynologyFileStationGetInfoPayload,
    signal,
  }).catch(throwItemReadFailure)

export const getSynologyFileStationBrowseItem = async (params: {
  path: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  mapSynologyFileStationItemToBrowseItem(
    await getSynologyFileStationItem(params),
  )

export const getSynologyFileStationItemMetadata = async (params: {
  path: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  mapSynologyFileStationItemToMetadata(await getSynologyFileStationItem(params))

/** The items of the folder at `folderPath`, or the shared folders without it. */
export const listSynologyFileStationBrowseItems = async ({
  folderPath,
  session,
  signal,
}: {
  folderPath?: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  browseSynologyFileStationItems({
    folderPath,
    requestPage: function requestListPage(params) {
      return requestSynologyJson({
        allowSelfSigned: session.allowSelfSigned,
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyFileStationListPagePayload,
        signal,
      }).catch(throwItemReadFailure)
    },
    session,
  })

export const downloadSynologyFileStationStream = async ({
  path,
  session,
}: {
  path: string
  session: SynologyRequestSession
}) =>
  downloadSynologyStream({
    allowSelfSigned: session.allowSelfSigned,
    urls: getSynologyFileStationDownloadUrls({ path, session }),
  })
