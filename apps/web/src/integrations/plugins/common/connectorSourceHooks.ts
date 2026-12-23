import { ObokuErrorCode, ObokuSharedError } from "@oboku/shared"
import type {
  LibrarySyncDocTypeFor,
  SettingsConnectorType,
} from "@oboku/shared"
import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import type { UseRefreshMetadataVariables } from "../types"

function useConnectorSynchronize<T extends SettingsConnectorType>(type: T) {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData({
    type,
  })

  return useMutation({
    mutationFn: async function extractSourceCredentials(
      librarySync: LibrarySyncDocTypeFor<T>,
    ) {
      const connectorLibrarySync: LibrarySyncDocTypeFor<SettingsConnectorType> =
        librarySync
      const connectorId = connectorLibrarySync.data_v2?.connectorId

      if (!connectorId) {
        throw new ObokuSharedError(
          ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED,
        )
      }

      const res = await extractConnectorData({ connectorId })

      return {
        providerCredentials: {
          password: res.data.password,
        },
      }
    },
  })
}

function useConnectorRefreshMetadata<T extends SettingsConnectorType>(
  type: T,
  { meta }: Pick<UseMutationOptions, "meta">,
) {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type },
    { meta },
  )

  return useMutation({
    meta,
    mutationFn: async function extractSourceCredentials({
      linkData,
    }: UseRefreshMetadataVariables<T>) {
      const connectorId = linkData?.connectorId

      if (!connectorId) {
        throw new ObokuSharedError(
          ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED,
        )
      }

      const res = await extractConnectorData({ connectorId })

      return {
        providerCredentials: {
          password: res.data.password,
        },
      }
    },
  })
}

export const connectorSourceHooks = <T extends SettingsConnectorType>(
  type: T,
) => ({
  useSynchronize: function useSynchronize() {
    return useConnectorSynchronize(type)
  },
  useRefreshMetadata: function useRefreshMetadata(
    options: Pick<UseMutationOptions, "meta">,
  ) {
    return useConnectorRefreshMetadata(type, options)
  },
})
