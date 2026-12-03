import {
  groupBy,
  isFileSupported,
  type KoofrCredentials,
  type KoofrLocation,
  listKoofrFilesRecursively,
  toKoofrModifiedAt,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"

const toParentPath = (path: string) =>
  path.slice(0, path.lastIndexOf("/")) || "/"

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
  const entries = await listKoofrFilesRecursively(credentials, directory)
  const entriesByParentPath = groupBy(entries, (entry) =>
    toParentPath(entry.path),
  )

  const toItems = (folderPath: string): SynchronizeAbleItem<"koofr">[] =>
    (entriesByParentPath[folderPath] ?? []).flatMap(function toSyncItem({
      path,
      file,
    }): SynchronizeAbleItem<"koofr">[] {
      const linkData = {
        connectorId,
        mountId: directory.mountId,
        filePath: path,
      }
      const modifiedAt = toKoofrModifiedAt(file)

      if (file.type === "dir") {
        return [
          {
            type: "folder",
            name: file.name,
            modifiedAt,
            linkData,
            items: toItems(path),
          },
        ]
      }

      const isSupported = isFileSupported({
        name: file.name,
        mimeType: file.contentType,
      })

      return isSupported
        ? [
            {
              type: "file",
              name: file.name,
              modifiedAt,
              linkData: { ...linkData, hash: file.hash },
            },
          ]
        : []
    })

  return toItems(directory.path)
}
