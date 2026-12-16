import { isFileSupported } from "@oboku/shared"
import {
  mapSynologyFileStationItemToMetadata,
  type SynologyFileStationItem,
} from "@oboku/synology"
import {
  SYNOLOGY_SYNC_CONCURRENCY,
  type SynologyRequestSession,
} from "../common/dsmRequests.js"
import {
  listPickedSynchronizeAbleItems,
  listSynchronizeAbleTree,
  type SyncEntry,
} from "../../plugins/listSynchronizeAbleTree.js"
import {
  getSynologyFileStationItem,
  listSynologyFileStationFolderItems,
  listSynologyFileStationShares,
} from "./client.js"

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

const toSyncEntry = ({
  connectorId,
  item,
  session,
}: {
  connectorId: string
  item: SynologyFileStationItem
  session: SynologyRequestSession
}): SyncEntry<"synology-file-station", SynologyFileStationItem> => {
  const metadata = mapSynologyFileStationItemToMetadata(item)
  const fields = {
    modifiedAt: metadata.modifiedAt ?? new Date().toISOString(),
    name: metadata.name,
  }

  if (metadata.type === "file") {
    return isFileSupported({ name: metadata.name })
      ? {
          ...fields,
          type: "file",
          linkData: {
            connectorId,
            filePath: metadata.path,
            ...toStatedFileFacts(metadata),
          },
        }
      : undefined
  }

  return {
    ...fields,
    type: "folder",
    linkData: { connectorId, filePath: metadata.path },
    listChildren: function listFolderChildren() {
      return listSynologyFileStationFolderItems({
        folderPath: metadata.path,
        session,
      })
    },
  }
}

/**
 * The supported files of every shared folder with `everything`, else at
 * `paths`, and under them, each once, in their folders. A folder that holds
 * no supported file is left out.
 *
 * @throws the `RemoteRequestError` of the first path that DSM cannot read,
 * such as a path that no longer exists.
 */
export const listSynchronizeAbleItems = async ({
  connectorId,
  everything,
  paths,
  session,
}: {
  connectorId: string
  everything: boolean
  paths: ReadonlyArray<string>
  session: SynologyRequestSession
}) => {
  function toFileStationSyncEntry(item: SynologyFileStationItem) {
    return toSyncEntry({ connectorId, item, session })
  }

  if (everything) {
    return listSynchronizeAbleTree({
      items: await listSynologyFileStationShares({ session }),
      concurrency: SYNOLOGY_SYNC_CONCURRENCY,
      toSyncEntry: toFileStationSyncEntry,
    })
  }

  return listPickedSynchronizeAbleItems({
    picks: paths,
    concurrency: SYNOLOGY_SYNC_CONCURRENCY,
    readPick: function readFileStationItem(path) {
      return getSynologyFileStationItem({ path, session })
    },
    toPickPath: function toItemPath(item) {
      return item.path
    },
    toSyncEntry: toFileStationSyncEntry,
  })
}
