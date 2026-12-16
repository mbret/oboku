import type { UseMutation$Options } from "reactjrx"
import type { TreeNode } from "../../../common/FileTreeView"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import type { SynologyConnectorSession } from "./client"
import {
  type SynologySessionSource,
  useRequestSynologySession,
} from "./useRequestSynologySession"

export type SynologyBrowseSession<TRoots> = {
  connectorId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyConnectorSession
  roots: TRoots
}

export type SynologyBrowseParams = {
  httpClientApi: HttpApiClientWeb
  session: SynologyConnectorSession
}

/** Lists the items at the top of a Synology source. */
export type SynologyRootBrowser<TItem> = (
  params: SynologyBrowseParams,
) => Promise<TItem[]>

/** The nodes of the folder `nodeId`. Throws when the NAS cannot list it. */
export type SynologyFolderLoader = (
  params: SynologyBrowseParams,
  nodeId: string,
) => Promise<TreeNode[]>

/**
 * Signs in to the NAS on each call, so that the tree never uses a session
 * that the NAS ended, and lists the top of the source with `listRoots`.
 */
export const useConnectSynology = <TRoots>({
  listRoots,
  options,
  sessionSource,
}: {
  listRoots: (params: SynologyBrowseParams) => Promise<TRoots>
  options?: Pick<UseMutation$Options<unknown>, "meta">
  sessionSource: SynologySessionSource
}) => {
  const httpClientApi = useHttpClientApi()
  const requestSession = useRequestSynologySession(sessionSource, options)

  return async function connectSynology(
    connectorId: string,
  ): Promise<SynologyBrowseSession<TRoots>> {
    const session = await requestSession({ connectorId, forceRefresh: true })
    const roots = await listRoots({ httpClientApi, session })

    return { connectorId, httpClientApi, session, roots }
  }
}
