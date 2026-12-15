/**
 * The `data_v2` of a library sync that signs in with a connector: the
 * connector, and the folders and files picked in `items`. With `everything`,
 * the sync covers what the source lists for Everything, and ignores `items`.
 */
export type ConnectorLibrarySyncData<Location> = {
  connectorId?: string
  everything?: boolean
  items?: ReadonlyArray<Location>
}

/** The library sync covers Everything, or at least one pick. */
export const isEverythingOrPicked = ({
  everything,
  items,
}: Pick<ConnectorLibrarySyncData<unknown>, "everything" | "items">) =>
  everything === true || (items?.length ?? 0) > 0
