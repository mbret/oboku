import type { SettingsConnectorDocType } from "@oboku/shared"
import { of } from "rxjs"

/**
 * A replacement for the `rxdb/RxDbProvider` module, whose database holds only
 * the settings, with the connectors that `listConnectors` returns.
 */
export const createFakeSettingsDatabaseModule = (
  listConnectors: () => ReadonlyArray<SettingsConnectorDocType> | undefined,
) => {
  const database = {
    settings: {
      findOne: function findSettings() {
        return {
          exec: async function readSettings() {
            return { connectors: listConnectors() }
          },
        }
      },
    },
  }

  return {
    getLatestDatabase: function getFakeDatabase() {
      return of(database)
    },
  }
}
