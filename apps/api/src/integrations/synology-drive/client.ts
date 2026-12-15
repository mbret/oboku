import { isFileSupported, toTopMostItems } from "@oboku/shared"
import { Logger } from "@nestjs/common"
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
  type SynologyApiCredentials,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveItem,
  type SynologySessionAuth,
} from "@oboku/synology"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import { mapWithConcurrency } from "../plugins/mapWithConcurrency.js"
import {
  downloadSynologyStream,
  requestSynologyJson,
  signInSynology,
  type SynologyRequestSession,
  throwItemReadFailure,
} from "../plugins/synology/dsmRequests.js"

const logger = new Logger("SynologyDriveClient")
const SYNOLOGY_DRIVE_SYNC_CONCURRENCY = 2

const countSynchronizeAbleItems = (
  items: SynchronizeAbleItem<"synology-drive">[],
): { files: number; folders: number } =>
  items.reduce(
    (acc, item) => {
      if (item.type === "file") {
        return {
          files: acc.files + 1,
          folders: acc.folders,
        }
      }

      const childCounts = countSynchronizeAbleItems(item.items ?? [])

      return {
        files: acc.files + childCounts.files,
        folders: acc.folders + 1 + childCounts.folders,
      }
    },
    { files: 0, folders: 0 },
  )

const isSupportedSynologyDriveItem = (item: SynologyDriveItem) => {
  const metadata = mapSynologyDriveItemToMetadata(item)

  return isFileSupported({
    mimeType: metadata.contentType,
    name: metadata.name,
  })
}

const toSessionAuth = (
  credentials: SynologyApiCredentials,
  connector: { url: string; username: string },
): SynologySessionAuth => ({
  ...credentials,
  baseUrl: connector.url,
  username: connector.username,
})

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

export const getSynologyDriveSession = async ({
  connector,
  providerCredentials,
}: {
  connector: { allowSelfSigned?: boolean; url: string; username: string }
  providerCredentials: SynologyApiCredentials
}) =>
  signInSynologyDrive(toSessionAuth(providerCredentials, connector), {
    allowSelfSigned: connector.allowSelfSigned,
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

const toSynchronizeAbleItem = async ({
  connectorId,
  item,
  session,
}: {
  connectorId: string
  item: SynologyDriveItem
  session: SynologyRequestSession
}): Promise<SynchronizeAbleItem<"synology-drive"> | null> => {
  const fileId = getSynologyDriveItemFileId(item)

  if (!fileId) {
    return null
  }

  const metadata = mapSynologyDriveItemToMetadata(item)
  const modifiedAt = metadata.modifiedAt ?? new Date().toISOString()

  if (getSynologyDriveItemType(item) === "file") {
    if (!isSupportedSynologyDriveItem(item)) {
      return null
    }

    return {
      linkData: {
        connectorId,
        fileId,
      },
      modifiedAt,
      name: getSynologyDriveItemName(item),
      type: "file",
    }
  }

  const children = await listFolderItems({
    path: `id:${fileId}`,
    session,
  })
  const childItems = (
    await mapWithConcurrency(
      children,
      async (child) =>
        toSynchronizeAbleItem({
          connectorId,
          item: child,
          session,
        }),
      SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
    )
  ).filter(
    (child): child is SynchronizeAbleItem<"synology-drive"> => child !== null,
  )

  if (childItems.length === 0) {
    return null
  }

  return {
    items: childItems,
    linkData: {
      connectorId,
      fileId,
    },
    modifiedAt,
    name: getSynologyDriveItemName(item),
    type: "folder",
  }
}

export const getSynchronizeAbleLibrarySyncFromItems = async ({
  connectorId,
  items,
  session,
}: {
  connectorId: string
  items: readonly string[]
  session: SynologyRequestSession
}) => {
  const uniqueItems = Array.from(new Set(items))

  logger.log(
    `Starting Synology Drive browsing for ${uniqueItems.length} selected item(s)`,
  )

  const pickedItems = await mapWithConcurrency(
    uniqueItems,
    async (fileId) =>
      getSynologyDriveItem({
        fileId,
        session,
      }),
    SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
  )
  const synchronizeAbleItems = (
    await mapWithConcurrency(
      toTopMostItems(pickedItems, getSynologyDriveItemPath),
      async (item) =>
        toSynchronizeAbleItem({
          connectorId,
          item,
          session,
        }),
      SYNOLOGY_DRIVE_SYNC_CONCURRENCY,
    )
  ).filter(
    (item): item is SynchronizeAbleItem<"synology-drive"> => item !== null,
  )

  const counts = countSynchronizeAbleItems(synchronizeAbleItems)

  logger.log(
    `Retrieved ${counts.files} file(s) and ${counts.folders} folder(s) from Synology Drive`,
  )

  return {
    items: synchronizeAbleItems,
  }
}
