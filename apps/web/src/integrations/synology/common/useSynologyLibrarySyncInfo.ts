import type { UseLibrarySyncInfo } from "../../plugins/types"
import { useConnector } from "../../../connectors/useConnector"
import {
  getHostname,
  getLabelWithLocationCount,
} from "../../plugins/common/librarySyncLabel"
import type { SynologyConnectorType } from "./synologySessionQueryOptions"

/**
 * The label of a library sync of a Synology source: `<scheme>://<username>@<host>`
 * with its count of locations, the name of the source while the connector is
 * unknown, or none without a library sync. A library sync of Everything has no
 * count.
 */
export const useSynologyLibrarySyncInfo = ({
  connectorType,
  name,
  scheme,
  librarySync,
  enabled,
}: Parameters<UseLibrarySyncInfo<SynologyConnectorType>>[0] & {
  connectorType: SynologyConnectorType
  name: string
  scheme: string
}) => {
  const { data: connector } = useConnector({
    id: librarySync?.data_v2?.connectorId,
    type: connectorType,
    enabled,
  })

  if (!librarySync) {
    return {
      name: undefined,
    }
  }

  const everything = librarySync.data_v2?.everything ?? false
  const locationsCount = librarySync.data_v2?.items?.length ?? 0
  const hostname = connector ? getHostname(connector.url) : undefined
  const label =
    connector && hostname
      ? `${scheme}://${connector.username}@${hostname}`
      : name

  return {
    name: everything ? label : getLabelWithLocationCount(label, locationsCount),
  }
}
