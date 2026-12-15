import {
  isFileSupported,
  mapWithConcurrency,
  toTopMostItems,
} from "@oboku/shared"
import {
  mapSynologyFileStationItemToMetadata,
  type SynologyFileStationItem,
} from "@oboku/synology"
import type { SynologyRequestSession } from "../synology/dsmRequests.js"
import type { SynchronizeAbleItem } from "../plugins/types.js"
import {
  getSynologyFileStationItem,
  listSynologyFileStationFolderItems,
} from "./client.js"

const SYNOLOGY_FILE_STATION_SYNC_CONCURRENCY = 2

type FileStationSyncItem = SynchronizeAbleItem<"synology-file-station">

/**
 * The size and last-modified date of a file, both absent unless DSM states
 * both, so a library sync drops the values it stored before.
 */
const toStatedFileFacts = ({
  size,
  modifiedAt,
}: {
  size?: number
  modifiedAt?: string
}) =>
  size !== undefined && modifiedAt !== undefined
    ? { fileSize: size, fileModifiedAt: modifiedAt }
    : { fileSize: undefined, fileModifiedAt: undefined }

const toSynchronizeAbleItem = async ({
  connectorId,
  item,
  session,
}: {
  connectorId: string
  item: SynologyFileStationItem
  session: SynologyRequestSession
}): Promise<FileStationSyncItem | null> => {
  const metadata = mapSynologyFileStationItemToMetadata(item)
  const modifiedAt = metadata.modifiedAt ?? new Date().toISOString()

  if (metadata.type === "file") {
    if (!isFileSupported({ name: metadata.name })) return null

    return {
      linkData: {
        connectorId,
        filePath: metadata.path,
        ...toStatedFileFacts(metadata),
      },
      modifiedAt,
      name: metadata.name,
      type: "file",
    }
  }

  const childItems = await toSynchronizeAbleItems({
    connectorId,
    items: await listSynologyFileStationFolderItems({
      folderPath: metadata.path,
      session,
    }),
    session,
  })

  if (childItems.length === 0) return null

  return {
    items: childItems,
    linkData: { connectorId, filePath: metadata.path },
    modifiedAt,
    name: metadata.name,
    type: "folder",
  }
}

const toSynchronizeAbleItems = async ({
  connectorId,
  items,
  session,
}: {
  connectorId: string
  items: ReadonlyArray<SynologyFileStationItem>
  session: SynologyRequestSession
}) =>
  (
    await mapWithConcurrency(
      items,
      (item) => toSynchronizeAbleItem({ connectorId, item, session }),
      SYNOLOGY_FILE_STATION_SYNC_CONCURRENCY,
    )
  ).filter((item): item is FileStationSyncItem => item !== null)

/**
 * The supported files at `paths` and under them, each once, in their folders.
 * A folder that holds no supported file is left out.
 *
 * @throws the `RemoteRequestError` of the first path that DSM cannot read,
 * such as a path that no longer exists.
 */
export const listSynchronizeAbleItems = async ({
  connectorId,
  paths,
  session,
}: {
  connectorId: string
  paths: ReadonlyArray<string>
  session: SynologyRequestSession
}) => {
  const pickedItems = await mapWithConcurrency(
    Array.from(new Set(paths)),
    (path) => getSynologyFileStationItem({ path, session }),
    SYNOLOGY_FILE_STATION_SYNC_CONCURRENCY,
  )

  return toSynchronizeAbleItems({
    connectorId,
    items: toTopMostItems(pickedItems, (item) => item.path),
    session,
  })
}
