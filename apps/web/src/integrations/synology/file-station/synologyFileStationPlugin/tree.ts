import { isFileSupported } from "@oboku/shared"
import type { SynologyFileStationBrowseItem } from "@oboku/synology"
import type { TreeNode } from "../../../../common/FileTreeView"
import type { SynologyFolderLoader } from "../../common/useConnectSynology"
import { browseSynologyFileStation } from "./client"

/** The folders and supported files of `items`, each with its path as id. */
export const toSynologyFileStationNodes = (
  items: ReadonlyArray<SynologyFileStationBrowseItem>,
): TreeNode[] =>
  items
    .filter(function isFolderOrSupportedFile(item) {
      return item.type === "folder" || isFileSupported({ name: item.name })
    })
    .map((item) => ({
      children: [],
      id: item.path,
      label: item.name,
      type: item.type,
    }))

export const loadSynologyFileStationFolder: SynologyFolderLoader =
  async function loadSynologyFileStationFolder(
    { httpClientApi, session },
    folderPath,
  ) {
    return toSynologyFileStationNodes(
      await browseSynologyFileStation({ folderPath, httpClientApi, session }),
    )
  }
