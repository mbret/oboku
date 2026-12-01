import { useMutation$ } from "reactjrx"
import { from, switchMap } from "rxjs"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import type {
  NewSettingsConnector,
  SettingsConnectorDocType,
  SettingsConnectorInput,
} from "@oboku/shared"

export const useAddConnector = <T extends SettingsConnectorDocType["type"]>({
  type,
}: {
  type: T
}) => {
  return useMutation$({
    mutationFn: (connector: SettingsConnectorInput<T>) => {
      return getLatestDatabase().pipe(
        switchMap((db) => {
          return from(
            // TypeScript cannot relate the generic `type` to the connector
            // shape of that type, so it cannot narrow the union here.
            db.settings.postConnector({
              ...connector,
              type,
            } as NewSettingsConnector),
          )
        }),
      )
    },
  })
}
