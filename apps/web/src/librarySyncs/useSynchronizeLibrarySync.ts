import {
  type LibrarySyncDocType,
  librarySyncsSync,
  ObokuErrorCode,
  ObokuSharedError,
} from "@oboku/shared"
import { useNetworkState } from "react-use"
import { useMutation$, isDefined } from "reactjrx"
import type { RxDocument } from "rxdb"
import { from, filter, switchMap, catchError, map, of } from "rxjs"
import { fromCreateDialog } from "../common/dialogs/fromCreateDialog"
import { createOfflineDialogOptions } from "../common/dialogs/presets"
import { useHttpClientApi } from "../http"
import { usePluginSynchronize } from "../integrations/plugins/usePluginSynchronize"
import { useDatabase } from "../rxdb"
import { awaitDocumentsPushed } from "../rxdb/replication/awaitDocumentsPushed"
import { useLibrarySyncIncrementalPatch } from "./useLibrarySyncIncrementalPatch"
import { Logger } from "../debug/logger.shared"
import { isCancelError } from "../errors/errors.shared"
import { isUnansweredRequestError } from "../http/httpClient.shared"

const toSyncRequestErrorCode = (error: unknown) => {
  if (error instanceof ObokuSharedError) return error.code

  return isUnansweredRequestError(error)
    ? ObokuErrorCode.ERROR_DATASOURCE_NETWORK_UNREACHABLE
    : ObokuErrorCode.ERROR_LIBRARY_SYNC_INTERNAL
}

/**
 * oboku's server reads the library sync from CouchDB, so this device's changes
 * to it must reach CouchDB before the sync request.
 */
const awaitLibrarySyncOnServer = (
  librarySync: RxDocument<LibrarySyncDocType>,
) =>
  awaitDocumentsPushed([librarySync]).catch(function failAsServerUnreachable(
    error: unknown,
  ) {
    throw new ObokuSharedError(
      ObokuErrorCode.ERROR_DATASOURCE_NETWORK_UNREACHABLE,
      error,
    )
  })

export const useSynchronizeLibrarySync = () => {
  const httpClientApi = useHttpClientApi()
  const { db: database } = useDatabase()
  const { mutateAsync: atomicUpdateLibrarySync } =
    useLibrarySyncIncrementalPatch()
  const synchronizeLibrarySync = usePluginSynchronize()
  const network = useNetworkState()

  return useMutation$({
    mutationFn: (_id: string) => {
      if (!network.online) {
        return fromCreateDialog(createOfflineDialogOptions())
      }

      if (!database) {
        throw new Error("No database")
      }

      const librarySync$ = from(
        database.datasource.findOne({ selector: { _id } }).exec(),
      )

      return librarySync$.pipe(
        filter(isDefined),
        switchMap((librarySync) => from(synchronizeLibrarySync(librarySync))),
        switchMap((data) => {
          return from(
            atomicUpdateLibrarySync({
              id: _id,
              patch: {
                syncStatus: "fetching",
                lastSyncErrorCode: null,
              },
            }),
          ).pipe(
            filter(isDefined),
            switchMap((fetchingLibrarySync) =>
              from(awaitLibrarySyncOnServer(fetchingLibrarySync)),
            ),
            switchMap(() =>
              from(
                librarySyncsSync({
                  client: httpClientApi.sdkClient,
                  body: {
                    dataSourceId: _id,
                    providerCredentials: data.providerCredentials,
                  },
                }),
              ),
            ),
            catchError(function recordSyncRequestFailure(error: unknown) {
              return from(
                atomicUpdateLibrarySync({
                  id: _id,
                  patch: {
                    syncStatus: null,
                    lastSyncErrorCode: toSyncRequestErrorCode(error),
                  },
                }),
              ).pipe(
                map(function rethrowSyncRequestFailure() {
                  throw error
                }),
              )
            }),
          )
        }),
        catchError((e) => {
          if (isCancelError(e)) return of(null)

          Logger.error(e)

          return of(null)
        }),
      )
    },
  })
}
