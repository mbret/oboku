import { useLingui } from "@lingui/react/macro"
import type { UseLibrarySyncInfo } from "../../plugins/types"
import { useConnector } from "../../../connectors/useConnector"
import {
  getHostname,
  getLabelWithLocations,
} from "../../plugins/common/librarySyncLabel"

export const useLibrarySyncInfo: UseLibrarySyncInfo<"webdav"> = ({
  librarySync,
  enabled,
}) => {
  const { i18n } = useLingui()
  const { data: connector } = useConnector({
    id: librarySync?.data_v2?.connectorId,
    enabled,
    type: "webdav",
  })

  if (!librarySync) {
    return {
      name: undefined,
    }
  }

  const hostname = connector && getHostname(connector.url)
  const label =
    connector && hostname
      ? `webdav://${connector.username}@${hostname}`
      : "webdav://?"

  return {
    name: getLabelWithLocations(label, librarySync.data_v2 ?? {}, i18n),
  }
}
