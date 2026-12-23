import { t } from "@lingui/core/macro"
import { isFileSupported } from "@oboku/shared"
import {
  isSynologyDriveRootNodeId,
  type SynologyDriveBrowseItem,
  type SynologyDriveBrowseNodeId,
  type SynologyDriveRootNodeId,
} from "@oboku/synology"
import type { TreeNode } from "../../../../../common/FileTreeView"
import type { SynologyFolderLoader } from "../../../common/useConnectSynology"
import { browseSynologyDrive } from "../client"

const toSynologyDriveRootLabel = (rootNodeId: SynologyDriveRootNodeId) =>
  rootNodeId === "root:my-drive" ? t`My Drive` : t`Team Folders`

/**
 * A node's id is the file id of its item, because a library sync stores its
 * locations and the targets of its directives by file id. My Drive and Team
 * Folders have no file id, so they keep their browse id.
 */
export const toSynologyDriveNodes = (
  items: ReadonlyArray<SynologyDriveBrowseItem>,
): TreeNode[] =>
  items
    .filter(function isFolderOrSupportedFile(item) {
      return item.type === "folder" || isFileSupported({ name: item.name })
    })
    .flatMap(function toNode(item): TreeNode[] {
      const node = { label: item.name, type: item.type, children: [] }

      if (item.fileId) return [{ ...node, id: item.fileId }]

      return isSynologyDriveRootNodeId(item.id)
        ? [
            {
              ...node,
              id: item.id,
              label: toSynologyDriveRootLabel(item.id),
              isGroup: true,
            },
          ]
        : []
    })

const toBrowseNodeId = (nodeId: string): SynologyDriveBrowseNodeId =>
  isSynologyDriveRootNodeId(nodeId) ? nodeId : `folder:${nodeId}`

export const loadSynologyDriveFolder: SynologyFolderLoader =
  async function loadSynologyDriveFolder({ httpClientApi, session }, nodeId) {
    return toSynologyDriveNodes(
      await browseSynologyDrive({
        httpClientApi,
        nodeId: toBrowseNodeId(nodeId),
        session,
      }),
    )
  }
