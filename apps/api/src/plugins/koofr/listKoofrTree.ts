import {
  groupBy,
  isFileSupported,
  type KoofrCredentials,
  type KoofrFile,
  type KoofrLocation,
  listKoofrFilesRecursively,
  toKoofrModifiedAt,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

const toParentPath = (path: string) =>
  path.slice(0, path.lastIndexOf("/")) || "/"

const isFolderOrSupportedFile = (file: KoofrFile) =>
  file.type === "dir" ||
  isFileSupported({ name: file.name, mimeType: file.contentType })

/** Filters each entry as Koofr's answer arrives, so that unsupported files never fill memory. */
const listKoofrFoldersAndSupportedFiles = async (
  credentials: KoofrCredentials,
  directory: KoofrLocation,
) => {
  const entries = []

  for await (const entry of listKoofrFilesRecursively(credentials, directory)) {
    if (isFolderOrSupportedFile(entry.file)) entries.push(entry)
  }

  return entries
}

/** The folders and supported files under `directory`, at any depth, as sync items. */
export const listKoofrTree = async ({
  credentials,
  connectorId,
  directory,
}: {
  credentials: KoofrCredentials
  connectorId: string
  directory: KoofrLocation
}) => {
  const entries = await listKoofrFoldersAndSupportedFiles(
    credentials,
    directory,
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
