import {
  type KoofrCredentials,
  type KoofrPlace,
  listKoofrFiles,
  listKoofrPlaces,
} from "@oboku/shared"
import type { ComponentProps } from "react"
import type { LazyTreeView } from "../../../common/FileTreeView"
import { useExtractConnectorData } from "../../../connectors/useExtractConnectorData"
import { notifyError } from "../../../notifications/toasts"
import { toFileNodes, toKoofrLocation } from "./browse"
import { toKoofrUserError } from "./errors"

export type KoofrConnection = {
  connectorId: string
  credentials: KoofrCredentials
  places: KoofrPlace[]
}

/** Signs in with a Koofr connector and lists the places of its account. */
export const useConnectKoofr = (
  options?: Pick<
    NonNullable<Parameters<typeof useExtractConnectorData>[1]>,
    "meta"
  >,
) => {
  const { mutateAsync: extractConnectorData } = useExtractConnectorData(
    { type: "koofr" },
    options,
  )

  return async function connectKoofr(
    connectorId: string,
  ): Promise<KoofrConnection> {
    const { data } = await extractConnectorData({ connectorId })
    const credentials = { username: data.username, password: data.password }
    const places = await listKoofrPlaces(credentials).catch(
      function throwUserError(error: unknown) {
        throw toKoofrUserError(error)
      },
    )

    return { connectorId, credentials, places }
  }
}

/**
 * Lists a folder of a tree of the Koofr account. A failure shows a toast and
 * lists nothing.
 */
export const createKoofrFolderLoader = (
  credentials: KoofrCredentials,
): ComponentProps<typeof LazyTreeView>["onLoadChildren"] =>
  async function loadKoofrFolder(nodeId) {
    const folder = toKoofrLocation(nodeId)

    try {
      return toFileNodes(folder, await listKoofrFiles(credentials, folder))
    } catch (error) {
      notifyError(toKoofrUserError(error))
      return []
    }
  }
