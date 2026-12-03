import { collectionsRefreshMetadata } from "@oboku/shared"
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
import { useCollectionIncrementalModify } from "./useCollectionIncrementalModify"
import { useHttpClientApi } from "../http"
import { useWithNetwork } from "../common/network/useWithNetwork"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import {
  getCollectionById,
  observeIsCollectionCoveredByLibrarySync,
} from "./dbHelpers"
import { CancelError, OfflineError } from "../errors/errors.shared"
import { useMutation$ } from "reactjrx"

const withoutGlobalErrorToast = { meta: { suppressGlobalErrorToast: true } }

export const useRefreshCollectionMetadata = () => {
  const httpClientApi = useHttpClientApi()
  const { mutateAsync: updateCollection } = useCollectionIncrementalModify(
    withoutGlobalErrorToast,
  )
  const getRefreshMetadataPluginData = usePluginRefreshMetadata(
    withoutGlobalErrorToast,
  )
  const withNetwork = useWithNetwork()

  return useMutation$({
    mutationFn: (collectionId: string) =>
      getLatestDatabase().pipe(
        withNetwork,
        switchMap((db) => {
          const collection$ = getCollectionById(db, collectionId)

          return collection$.pipe(
            switchMap((collection) => {
              if (!collection) throw new Error("Invalid collection id")

              const pluginData$ = observeIsCollectionCoveredByLibrarySync(
                db,
                collection,
              ).pipe(
                first(),
                switchMap(
                  function getSourceCredentials(isCoveredByLibrarySync) {
                    const { linkType, linkData } = collection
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
                    updateCollection({
                      _id: collectionId,
                      metadataUpdateStatus: "fetching",
                      lastMetadataStartedAt: new Date().toISOString(),
                    }),
                  ).pipe(
                    switchMap(() =>
                      from(
                        collectionsRefreshMetadata({
                          client: httpClientApi.sdkClient,
                          body: {
                            collectionId,
                            providerCredentials,
                            // The API refreshes softly when `soft` is missing.
                            soft: false,
                          },
                        }),
                      ),
                    ),
                    catchError((error) => {
                      return from(
                        updateCollection({
                          _id: collectionId,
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
