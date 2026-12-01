import { useConnector } from "../../../connectors/useConnector"
import { getLabelWithLocationCount } from "../../plugins/common/librarySyncLabel"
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

  const { everything = false, items = [] } = librarySync.data_v2 ?? {}
  const label = `koofr://${connector?.username ?? "?"}`

  return {
    name: everything ? label : getLabelWithLocationCount(label, items.length),
  }
}
