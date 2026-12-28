import { useLingui } from "@lingui/react/macro"
import type { UseLibrarySyncInfo } from "../../plugins/types"
import { useConnector } from "../../../connectors/useConnector"
import {
  getHostname,
  getLabelWithLocations,
} from "../../plugins/common/librarySyncLabel"
import type { SynologyConnectorType } from "./synologySessionQueryOptions"

/**
 * The label of a library sync of a Synology source: `<scheme>://<username>@<host>`
 * with its count of locations, the name of the source while the connector is
 * unknown, or none without a library sync.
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
  const { i18n } = useLingui()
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

  const hostname = connector ? getHostname(connector.url) : undefined
  const label =
    connector && hostname
      ? `${scheme}://${connector.username}@${hostname}`
      : name

  return {
    name: getLabelWithLocations(label, librarySync.data_v2 ?? {}, i18n),
  }
}
