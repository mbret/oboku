import { useCallback } from "react"
import type { SynologyDriveBrowseItem } from "@oboku/synology"
import type { TreeNode } from "../../../../common/FileTreeView"
import { useHttpClientApi } from "../../../../http"
import { browseSynologyDrive, type SynologyDriveSession } from "../client"
import { isSynologyDriveBrowseNodeId } from "./tree"

export const useLoadChildren = <TTreeNode extends TreeNode>({
  mapItems,
  onError,
  session,
}: {
  mapItems: (items: SynologyDriveBrowseItem[]) => TTreeNode[]
  onError?: (error: unknown) => void
  session: SynologyDriveSession | undefined
}) => {
  const httpClientApi = useHttpClientApi()

  return useCallback(
    async (nodeId: string): Promise<TTreeNode[]> => {
      if (!session || !isSynologyDriveBrowseNodeId(nodeId)) {
        return []
      }

      try {
        const response = await browseSynologyDrive({
          httpClientApi,
          nodeId,
          session,
        })

        return mapItems(response.items)
      } catch (error) {
        if (!onError) {
          throw error
        }

        onError(error)

        return []
      }
    },
    [httpClientApi, mapItems, onError, session],
  )
}
