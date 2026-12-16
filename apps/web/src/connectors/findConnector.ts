import type { SettingsConnectorDocType } from "@oboku/shared"
import { from, map } from "rxjs"
import { throwIfNotDefined } from "../common/rxjs/operators"
import type { Database } from "../rxdb"
import { isConnectorOfType } from "../rxdb/collections/settings"

/**
 * The settings of `database`, and the connector `connectorId` in them. Throws
 * when the settings hold no such connector, or one of another type than
 * `type`.
 */
export const findConnector$ = <T extends SettingsConnectorDocType["type"]>(
  database: Database,
  { connectorId, type }: { connectorId: string; type: T },
) =>
  from(database.settings.findOne("settings").exec()).pipe(
    throwIfNotDefined,
    map(function findConnectorInSettings(settings) {
      const connector = settings.connectors?.find(
        ({ id }) => id === connectorId,
      )

      if (!connector) {
        throw new Error(`Connector ${connectorId} not found`)
      }

      if (!isConnectorOfType(connector, type)) {
        throw new Error(`Connector ${connectorId} is not a ${type} connector`)
      }

      return { settings, connector }
    }),
  )
