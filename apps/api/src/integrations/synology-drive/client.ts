import { isFileSupported } from "@oboku/shared"
import {
  browseSynologyDriveItems,
  buildSynologyDriveGetItemParams,
  buildSynologyDriveLoginParams,
  getSynologyDriveDownloadUrls,
  getSynologyDriveItemFileId,
  getSynologyDriveItemName,
  getSynologyDriveItemPath,
  getSynologyDriveItemType,
  listAllSynologyDriveFolderItems,
  mapSynologyDriveItemToBrowseItem,
  mapSynologyDriveItemToMetadata,
  parseSynologyDriveGetItemPayload,
  parseSynologyDriveListPagePayload,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveItem,
  type SynologySessionAuth,
} from "@oboku/synology"
import {
  downloadSynologyStream,
  requestSynologyJson,
  signInSynology,
  type SynologyRequestSession,
  throwItemReadFailure,
} from "../synology/dsmRequests.js"
import {
  listSynologySynchronizeAbleItems,
  type SynologySyncEntry,
} from "../synology/listSynologySynchronizeAbleItems.js"

const isSupportedSynologyDriveItem = (item: SynologyDriveItem) => {
  const metadata = mapSynologyDriveItemToMetadata(item)

  return isFileSupported({
    mimeType: metadata.contentType,
    name: metadata.name,
  })
}

export const signInSynologyDrive = async (
  auth: SynologySessionAuth,
  options?: { allowSelfSigned?: boolean; signal?: AbortSignal },
) =>
  signInSynology({
    auth,
    loginParams: buildSynologyDriveLoginParams(auth),
    allowSelfSigned: options?.allowSelfSigned,
    signal: options?.signal,
  })

const listFolderItems = async ({
  path,
  session,
}: {
  path: string
  session: SynologyRequestSession
}) =>
  listAllSynologyDriveFolderItems({
    path,
    requestPage: (params) =>
      requestSynologyJson({
        allowSelfSigned: session.allowSelfSigned,
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyDriveListPagePayload,
      }).catch(throwItemReadFailure),
    session,
  })

const getSynologyDriveItem = async ({
  fileId,
  session,
  signal,
}: {
  fileId: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  requestSynologyJson({
    allowSelfSigned: session.allowSelfSigned,
    baseUrl: session.auth.baseUrl,
    params: buildSynologyDriveGetItemParams({
      fileId,
      session,
    }),
    parse: parseSynologyDriveGetItemPayload,
    signal,
  }).catch(throwItemReadFailure)

export const getSynologyDriveBrowseItem = async (params: {
  fileId: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) => mapSynologyDriveItemToBrowseItem(await getSynologyDriveItem(params))

/** The children of `nodeId`, or the roots without it. */
export const listSynologyDriveBrowseItems = async ({
  nodeId,
  session,
  signal,
}: {
  nodeId?: SynologyDriveBrowseNodeId
  session: SynologyRequestSession
  signal?: AbortSignal
}) =>
  browseSynologyDriveItems({
    nodeId,
    requestPage: function requestListPage(params) {
      return requestSynologyJson({
        allowSelfSigned: session.allowSelfSigned,
        baseUrl: session.auth.baseUrl,
        params,
        parse: parseSynologyDriveListPagePayload,
        signal,
      }).catch(throwItemReadFailure)
    },
    session,
  })

export const getSynologyDriveItemMetadata = async (params: {
  fileId: string
  session: SynologyRequestSession
  signal?: AbortSignal
}) => mapSynologyDriveItemToMetadata(await getSynologyDriveItem(params))

export const downloadSynologyDriveStream = async ({
  fileId,
  session,
}: {
  fileId: string
  session: SynologyRequestSession
}) =>
  downloadSynologyStream({
    allowSelfSigned: session.allowSelfSigned,
    urls: getSynologyDriveDownloadUrls({ fileId, session }),
  })

const toSyncEntry = ({
  connectorId,
  item,
  session,
}: {
  connectorId: string
  item: SynologyDriveItem
  session: SynologyRequestSession
}): SynologySyncEntry<"synology-drive", SynologyDriveItem> => {
  const fileId = getSynologyDriveItemFileId(item)

  if (!fileId) return undefined

  const fields = {
    linkData: { connectorId, fileId },
    modifiedAt:
      mapSynologyDriveItemToMetadata(item).modifiedAt ??
      new Date().toISOString(),
    name: getSynologyDriveItemName(item),
  }

  if (getSynologyDriveItemType(item) === "file") {
    return isSupportedSynologyDriveItem(item)
      ? { ...fields, type: "file" }
      : undefined
  }

  return {
    ...fields,
    type: "folder",
    listChildren: function listFolderChildren() {
      return listFolderItems({ path: `id:${fileId}`, session })
    },
  }
}

/**
 * The supported files of the items `items`, given by file id, and under them,
 * in their folders. A folder that holds no supported file is left out.
 */
export const getSynchronizeAbleLibrarySyncFromItems = async ({
  connectorId,
  items,
  session,
}: {
  connectorId: string
  items: readonly string[]
  session: SynologyRequestSession
}) => ({
  items: await listSynologySynchronizeAbleItems({
    picks: items,
    readPick: function readDriveItem(fileId) {
      return getSynologyDriveItem({ fileId, session })
    },
    toPickPath: getSynologyDriveItemPath,
    toSyncEntry: function toDriveSyncEntry(item) {
      return toSyncEntry({ connectorId, item, session })
    },
  }),
})
