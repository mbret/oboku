import type { LocationsLibrarySyncData } from "./locationsLibrarySyncData"

/**
 * The `data_v2` of a library sync that signs in with a connector: the
 * connector, and what the library sync covers.
 */
export type ConnectorLibrarySyncData<Location> =
  LocationsLibrarySyncData<Location> & {
    connectorId?: string
  }
