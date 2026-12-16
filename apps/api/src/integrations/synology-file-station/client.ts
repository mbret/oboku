import {
  browseSynologyFileStationItems,
  buildSynologyFileStationGetInfoParams,
  buildSynologyFileStationLoginParams,
  getSynologyFileStationDownloadUrls,
  listAllSynologyFileStationFolderItems,
  listAllSynologyFileStationShares,
  mapSynologyFileStationItemToBrowseItem,
  mapSynologyFileStationItemToMetadata,
  parseSynologyFileStationGetInfoPayload,
  parseSynologyFileStationListPagePayload,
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

export const getSynologyFileStationItem = async ({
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

const toListPageRequest = ({
  session,
  signal,
}: {
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  function requestListPage(params: URLSearchParams) {
    return requestSynologyJson({
      allowSelfSigned: session.allowSelfSigned,
      baseUrl: session.auth.baseUrl,
      params,
      parse: parseSynologyFileStationListPagePayload,
      signal,
    }).catch(throwItemReadFailure)
  }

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
    requestPage: toListPageRequest({ session, signal }),
    session,
  })

/** The shared folders that the account sees. */
export const listSynologyFileStationShares = async ({
  session,
}: {
  session: SynologyRequestSession
}) =>
  listAllSynologyFileStationShares({
    requestPage: toListPageRequest({ session }),
    session,
  })

export const listSynologyFileStationFolderItems = async ({
  folderPath,
  session,
}: {
  folderPath: string
  session: SynologyRequestSession
}) =>
  listAllSynologyFileStationFolderItems({
    folderPath,
    requestPage: toListPageRequest({ session }),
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
