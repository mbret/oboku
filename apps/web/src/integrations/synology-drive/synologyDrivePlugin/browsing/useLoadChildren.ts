import { useCallback } from "react"
import {
  isSynologyDriveBrowseNodeId,
  type SynologyDriveBrowseItem,
} from "@oboku/synology"
import type { TreeNode } from "../../../../common/FileTreeView"
import { useHttpClientApi } from "../../../../http"
import type { SynologyConnectorSession } from "../../../synology/client"
import { browseSynologyDrive } from "../client"

export const useLoadChildren = <TTreeNode extends TreeNode>({
  mapItems,
  onError,
  session,
}: {
  mapItems: (items: SynologyDriveBrowseItem[]) => TTreeNode[]
  onError?: (error: unknown) => void
  session: SynologyConnectorSession | undefined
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
