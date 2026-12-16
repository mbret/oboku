import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"
import { queryOptions, skipToken, useQueryClient } from "@tanstack/react-query"
import type { UseMutation$Options } from "reactjrx"
import { firstValueFrom, map, switchMap } from "rxjs"
import { findConnector$ } from "../../../connectors/findConnector"
import type { ConnectionParams } from "../../../connectors/TestConnection"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import { getLatestDatabase } from "../../../rxdb/RxDbProvider"
import type { SynologyConnectorSession } from "./client"
import { isSynologySessionError } from "./errors"

export type SynologyConnectorType = Extract<
  SettingsConnectorType,
  "synology-drive" | "synology-file-station"
>

type SynologyConnectorDocType = Extract<
  SettingsConnectorDocType,
  { type: SynologyConnectorType }
>

/** How a Synology source opens a session. */
export type SynologySessionSource = {
  connectorType: SynologyConnectorType
  signIn: (params: {
    connection: ConnectionParams
    httpClientApi: HttpApiClientWeb
  }) => Promise<SynologyConnectorSession>
}

// DSM does not tell the browser how long a session lasts, so oboku signs in
// again after this time.
const SYNOLOGY_SESSION_MAX_AGE_MS = 15 * 60 * 1000

/**
 * The session that oboku keeps for `connector`. The key holds the whole
 * connector, so an edited connector gets a new session. Without `signIn`, the
 * query only reads the session that a sign-in left.
 */
export const createSynologySessionQueryOptions = ({
  connector,
  signIn,
}: {
  connector: SynologyConnectorDocType
  signIn?: () => Promise<SynologyConnectorSession>
}) =>
  queryOptions({
    queryKey: ["synology-session", connector],
    queryFn: signIn ?? skipToken,
    staleTime: SYNOLOGY_SESSION_MAX_AGE_MS,
    gcTime: SYNOLOGY_SESSION_MAX_AGE_MS,
  })

/**
 * Returns `withSynologySession`, which calls `run` with the session of the
 * connector `connectorId`: the one oboku keeps, or a new one when there is
 * none, when it is too old, or with `forceRefresh`. When the NAS refuses the
 * session, it signs in again and calls `run` once more.
 */
export const useSynologySession = (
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
        switchMap((database) =>
          findConnector$(database, { connectorId, type: connectorType }),
        ),
        map((found) => found.connector),
      ),
    )
    const sessionQueryOptions = createSynologySessionQueryOptions({
      connector,
      signIn: async function signInWithConnector() {
        const { data } = await extractConnectorData({ connectorId })

        return signIn({ connection: data, httpClientApi })
      },
    })
    const session = await queryClient.fetchQuery(
      forceRefresh
        ? { ...sessionQueryOptions, staleTime: 0 }
        : sessionQueryOptions,
    )

    try {
      return await run(session)
    } catch (error) {
      if (!isSynologySessionError(error)) throw error

      await queryClient.invalidateQueries({
        queryKey: sessionQueryOptions.queryKey,
        refetchType: "none",
      })

      return run(await queryClient.fetchQuery(sessionQueryOptions))
    }
  }
}
