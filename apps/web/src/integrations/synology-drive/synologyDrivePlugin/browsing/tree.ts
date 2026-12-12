import { isFileSupported } from "@oboku/shared"
import type {
  SynologyDriveBrowseItem,
  SynologyDriveBrowseNodeId,
} from "@oboku/synology"
import type { TreeNode } from "../../../../common/FileTreeView"

export type SynologyTreeNode = Omit<TreeNode, "children" | "id"> & {
  children: SynologyTreeNode[]
  fileId?: string
  id: SynologyDriveBrowseNodeId
}

export const isSynologyDriveFolderOrSupportedFile = (
  item: SynologyDriveBrowseItem,
) => item.type === "folder" || isFileSupported({ name: item.name })

export const toTreeNodeList = (
  items: SynologyDriveBrowseItem[],
  options?: {
    filterItem?: (item: SynologyDriveBrowseItem) => boolean
  },
): SynologyTreeNode[] =>
  items
    .filter((item) => options?.filterItem?.(item) ?? true)
    .map((item) => ({
      children: [],
      fileId: item.fileId,
      id: item.id,
      label: item.name,
      type: item.type,
    }))

export const isSynologyDriveBrowseNodeId = (
  nodeId: string,
): nodeId is SynologyDriveBrowseNodeId =>
  nodeId.startsWith("root:") ||
  nodeId.startsWith("folder:") ||
  nodeId.startsWith("file:")
