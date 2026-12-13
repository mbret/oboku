import {
  groupBy,
  isKoofrFolderOrSupportedFile,
  type KoofrCredentials,
  type KoofrLocation,
  toKoofrModifiedAt,
} from "@oboku/shared"
import { listKoofrFilesRecursively } from "./client.js"
import type { SynchronizeAbleItem } from "../plugins/types.js"

const toParentPath = (path: string) =>
  path.slice(0, path.lastIndexOf("/")) || "/"

const listKoofrFoldersAndSupportedFiles = async (
  credentials: KoofrCredentials,
  directory: KoofrLocation,
  signal: AbortSignal,
) => {
  const entries = []
  const listing = listKoofrFilesRecursively(credentials, directory, { signal })

  for await (const entry of listing) {
    if (isKoofrFolderOrSupportedFile(entry.file)) entries.push(entry)
  }

  return entries
}

/** The folders and supported files under `directory`, at any depth, as sync items. */
export const listKoofrTree = async ({
  credentials,
  connectorId,
  directory,
  signal,
}: {
  credentials: KoofrCredentials
  connectorId: string
  directory: KoofrLocation
  signal: AbortSignal
}) => {
  const entries = await listKoofrFoldersAndSupportedFiles(
    credentials,
    directory,
    signal,
  )
  const entriesByParentPath = groupBy(entries, (entry) =>
    toParentPath(entry.path),
  )

  const toItems = (folderPath: string): SynchronizeAbleItem<"koofr">[] =>
    (entriesByParentPath[folderPath] ?? []).map(function toSyncItem({
      path,
      file,
    }): SynchronizeAbleItem<"koofr"> {
      const linkData = {
        connectorId,
        mountId: directory.mountId,
        filePath: path,
      }
      const modifiedAt = toKoofrModifiedAt(file)

      if (file.type === "dir") {
        return {
          type: "folder",
          name: file.name,
          modifiedAt,
          linkData,
          items: toItems(path),
        }
      }

      return {
        type: "file",
        name: file.name,
        modifiedAt,
        linkData: { ...linkData, hash: file.hash },
      }
    })

  return toItems(directory.path)
}
