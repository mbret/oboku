import { useConnector } from "../../../connectors/useConnector"
import type { UseLibrarySyncInfo } from "../../plugins/types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"koofr"> = ({
  librarySync,
  enabled,
}) => {
  const { data: connector } = useConnector({
    id: librarySync?.data_v2?.connectorId,
    enabled,
    type: "koofr",
  })

  if (!librarySync) return { name: undefined }

  const directory = librarySync.data_v2?.directory ?? ""

  return {
    name: `koofr://${connector?.username ?? "?"}/${directory}`,
  }
}
