import { useQueryClient } from "@tanstack/react-query"
import type { UseMutation$Options } from "reactjrx"
import { firstValueFrom, map, switchMap } from "rxjs"
import { findConnector$ } from "../../../connectors/findConnector"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import { getLatestDatabase } from "../../../rxdb/RxDbProvider"
import type { SynologyConnectorSession } from "./client"
import { isSynologySessionError } from "./errors"
import {
  createSynologySessionQueryOptions,
  type SynologyConnectorType,
} from "./synologySessionQueryOptions"

/** How a Synology source opens a session. */
export type SynologySessionSource = {
  connectorType: SynologyConnectorType
  signIn: (params: {
    connection: ConnectionParams
    httpClientApi: HttpApiClientWeb
  }) => Promise<SynologyConnectorSession>
}

/**
 * Returns `withSynologySession`, which calls `run` with the session of the
 * connector `connectorId`: the one oboku keeps, or a new one when there is
 * none, when it is too old, or with `forceRefresh`. When the NAS refuses the
 * session, it signs in again and calls `run` once more.
 */
export const useWithSynologySession = (
  { connectorType, signIn }: SynologySessionSource,
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) => {
  const queryClient = useQueryClient()
  const httpClientApi = useHttpClientApi()
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: connectorType },
    options,
  )

  return async function withSynologySession<T>(
    connectorId: string,
    run: (session: SynologyConnectorSession) => Promise<T>,
    { forceRefresh = false }: { forceRefresh?: boolean } = {},
  ) {
    const connector = await firstValueFrom(
      getLatestDatabase().pipe(
        switchMap(function findSynologyConnector(database) {
          return findConnector$(database, { connectorId, type: connectorType })
        }),
        map(function toConnector(found) {
          return found.connector
        }),
      ),
    )
    const sessionQueryOptions = createSynologySessionQueryOptions({
      connector,
      signIn: async function signInWithConnector() {
        const { data } = await extractConnectorData({ connectorId })

        return signIn({ connection: data, httpClientApi })
      },
    })
    const session = await queryClient.query(
      forceRefresh
        ? { ...sessionQueryOptions, staleTime: 0 }
        : sessionQueryOptions,
    )

    try {
      return await run(session)
    } catch (error) {
      if (!isSynologySessionError(error)) throw error

      const isRefusedSessionKept =
        queryClient.getQueryData(sessionQueryOptions.queryKey)?.sid ===
        session.sid

      if (isRefusedSessionKept) {
        await queryClient.invalidateQueries({
          queryKey: sessionQueryOptions.queryKey,
          refetchType: "none",
        })
      }

      return run(await queryClient.query(sessionQueryOptions))
    }
  }
}
