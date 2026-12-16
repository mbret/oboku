import { useQuery } from "@tanstack/react-query"
import { ConnectorStatusChip } from "../../../connectors/ConnectorStatusChip"
import {
  createSynologySessionQueryOptions,
  type SynologyConnectorDocType,
} from "./synologySessionQueryOptions"

/** "Signed in" while oboku keeps a session for the connector. It never signs in. */
export function SynologySessionChip({
  connector,
}: {
  connector: SynologyConnectorDocType
}) {
  const { isSuccess: isSignedIn } = useQuery(
    createSynologySessionQueryOptions({ connector }),
  )

  return isSignedIn ? (
    <ConnectorStatusChip size="small" label="Signed in" />
  ) : null
}
