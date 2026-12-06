import { shelvesRefreshMetadata } from "@oboku/shared"
import {
  catchError,
  defaultIfEmpty,
  EMPTY,
  first,
  from,
  map,
  switchMap,
} from "rxjs"
import { usePluginRefreshMetadata } from "../integrations/plugins/usePluginRefreshMetadata"
import type { UseRefreshMetadataRequest } from "../integrations/plugins/types"
import { useShelfIncrementalModify } from "./useShelfIncrementalModify"
import { useHttpClientApi } from "../http"
import { useWithNetwork } from "../common/network/useWithNetwork"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import { getShelfById, observeIsShelfCoveredByLibrarySync } from "./dbHelpers"
import { CancelError, OfflineError } from "../errors/errors.shared"
import { useMutation$ } from "reactjrx"

const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export const useRefreshShelfMetadata = () => {
  const httpClientApi = useHttpClientApi()
  const { mutateAsync: updateShelf } = useShelfIncrementalModify(
    withoutGlobalErrorToast,
  )
  const getRefreshMetadataPluginData = usePluginRefreshMetadata(
    withoutGlobalErrorToast,
  )
  const withNetwork = useWithNetwork()

  return useMutation$({
    mutationFn: (shelfId: string) =>
      getLatestDatabase().pipe(
        withNetwork,
        switchMap((db) => {
          const shelf$ = getShelfById(db, shelfId)

          return shelf$.pipe(
            switchMap((shelf) => {
              if (!shelf) throw new Error("Invalid collection id")

              const pluginData$ = observeIsShelfCoveredByLibrarySync(
                db,
                shelf,
              ).pipe(
                first(),
                switchMap(
                  function getSourceCredentials(isCoveredByLibrarySync) {
                    const { linkType, linkData } = shelf
                    const refreshRequest: UseRefreshMetadataRequest =
                      isCoveredByLibrarySync && linkType && linkData
                        ? { linkType, linkData }
                        : { linkType: "file" }

                    return from(getRefreshMetadataPluginData(refreshRequest))
                  },
                ),
              )

              return pluginData$.pipe(
                switchMap(({ providerCredentials }) => {
                  return from(
                    updateShelf({
                      _id: shelfId,
                      metadataUpdateStatus: "fetching",
                      lastMetadataStartedAt: new Date().toISOString(),
                    }),
                  ).pipe(
                    switchMap(() =>
                      from(
                        shelvesRefreshMetadata({
                          client: httpClientApi.sdkClient,
                          body: {
                            collectionId: shelfId,
                            providerCredentials,
                            // The API refreshes softly when `soft` is missing.
                            soft: false,
                          },
                        }),
                      ),
                    ),
                    catchError((error) => {
                      return from(
                        updateShelf({
                          _id: shelfId,
                          metadataUpdateStatus: "idle",
                        }),
                      ).pipe(
                        map(() => {
                          throw error
                        }),
                      )
                    }),
                  )
                }),
              )
            }),
          )
        }),
        catchError((e) => {
          if (e instanceof CancelError || e instanceof OfflineError)
            return EMPTY

          throw e
        }),
        defaultIfEmpty(null),
      ),
  })
}
