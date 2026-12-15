import type {
  SynologyDriveBrowseItem,
  SynologyDriveBrowseNodeId,
} from "@oboku/synology"
import type { TreeNode } from "../../../../common/FileTreeView"
import { isSynologyDriveFolderOrSupportedFile } from "./tree"

type SynologyDriveRootNodeId = Extract<
  SynologyDriveBrowseNodeId,
  `root:${string}`
>

const isSynologyDriveRootNodeId = (
  nodeId: string,
): nodeId is SynologyDriveRootNodeId =>
  nodeId === "root:my-drive" || nodeId === "root:team-folders"

/**
 * A node's id is the file id of its item, because a library sync stores its
 * locations and the targets of its directives by file id. My Drive and Team
 * Folders have no file id, so they keep their browse id.
 */
export const toSynologyDriveNodes = (
  items: ReadonlyArray<SynologyDriveBrowseItem>,
): TreeNode[] =>
  items
    .filter(isSynologyDriveFolderOrSupportedFile)
    .flatMap(function toNode(item): TreeNode[] {
      const node = { label: item.name, type: item.type, children: [] }

      if (item.fileId) return [{ ...node, id: item.fileId }]

      return isSynologyDriveRootNodeId(item.id)
        ? [{ ...node, id: item.id, canSelect: false }]
        : []
    })

export const toBrowseNodeId = (nodeId: string): SynologyDriveBrowseNodeId =>
  isSynologyDriveRootNodeId(nodeId) ? nodeId : `folder:${nodeId}`
