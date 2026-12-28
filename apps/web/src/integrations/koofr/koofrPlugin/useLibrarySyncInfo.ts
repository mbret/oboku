import { useLingui } from "@lingui/react/macro"
import { useConnector } from "../../../connectors/useConnector"
import { getLabelWithLocations } from "../../plugins/common/librarySyncLabel"
import type { UseLibrarySyncInfo } from "../../plugins/types"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"koofr"> = ({
  librarySync,
  enabled,
}) => {
  const { i18n } = useLingui()
  const { data: connector } = useConnector({
    id: librarySync?.data_v2?.connectorId,
    enabled,
    type: "koofr",
  })

  if (!librarySync) return { name: undefined }

  const label = `koofr://${connector?.username ?? "?"}`

  return {
    name: getLabelWithLocations(label, librarySync.data_v2 ?? {}, i18n),
  }
}
