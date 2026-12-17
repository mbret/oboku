import { Logger } from "@nestjs/common"
import { isFileSupported, type SynchronizeAbleLibrarySync } from "@oboku/shared"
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
  listSynologyDriveTopItems,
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
  SYNOLOGY_SYNC_CONCURRENCY,
  signInSynology,
  type SynologyRequestSession,
  throwItemReadFailure,
} from "../common/dsmRequests.js"
import {
  listPickedSynchronizeAbleItems,
  type SyncEntry,
  listSynchronizeAbleTree,
} from "../../plugins/listSynchronizeAbleTree.js"

const logger = new Logger("SynologyDriveClient")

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

const toListPageRequest = (
  session: SynologyRequestSession,
  signal?: AbortSignal,
) =>
  function requestListPage(params: URLSearchParams) {
    return requestSynologyJson({
      allowSelfSigned: session.allowSelfSigned,
      baseUrl: session.auth.baseUrl,
      params,
      parse: parseSynologyDriveListPagePayload,
      signal,
    }).catch(throwItemReadFailure)
  }

const listFolderItems = async ({
  path,
  session,
}: {
  path: string
  session: SynologyRequestSession
}) =>
  listAllSynologyDriveFolderItems({
    path,
    requestPage: toListPageRequest(session),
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
    requestPage: toListPageRequest(session, signal),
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
}): SyncEntry<"synology-drive", SynologyDriveItem> => {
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

const listPickedSyncItems = async ({
  connectorId,
  items,
  session,
}: {
  connectorId: string
  items: readonly string[]
  session: SynologyRequestSession
}) =>
  listPickedSynchronizeAbleItems({
    picks: items,
    concurrency: SYNOLOGY_SYNC_CONCURRENCY,
    readPick: function readDriveItem(fileId) {
      return getSynologyDriveItem({ fileId, session })
    },
    toPickPath: getSynologyDriveItemPath,
    toSyncEntry: function toDriveSyncEntry(item) {
      return toSyncEntry({ connectorId, item, session })
    },
  })

const listEverythingSyncItems = async ({
  connectorId,
  session,
}: {
  connectorId: string
  session: SynologyRequestSession
}) => {
  const { items, teamFoldersError } = await listSynologyDriveTopItems({
    requestPage: toListPageRequest(session),
    session,
  })
  const isPartial = teamFoldersError !== undefined

  if (isPartial) {
    logger.warn(
      "Synology Drive did not list the team folders: the sync covers My Drive only",
      teamFoldersError,
    )
  }

  return {
    items: await listSynchronizeAbleTree({
      items,
      concurrency: SYNOLOGY_SYNC_CONCURRENCY,
      toSyncEntry: function toDriveSyncEntry(item) {
        return toSyncEntry({ connectorId, item, session })
      },
    }),
    isPartial,
  }
}

/**
 * The supported files of Everything, or of the picks in `items`, and under
 * them, in their folders. A folder that holds no supported file is left out.
 * With `everything`, the sync covers the items at the top of My Drive and the
 * team folders, and ignores `items`.
 */
export const getSynchronizeAbleLibrarySync = async ({
  connectorId,
  everything,
  items,
  session,
}: {
  connectorId: string
  everything: boolean
  items: readonly string[]
  session: SynologyRequestSession
}): Promise<SynchronizeAbleLibrarySync<"synology-drive">> =>
  everything
    ? listEverythingSyncItems({ connectorId, session })
    : { items: await listPickedSyncItems({ connectorId, items, session }) }
