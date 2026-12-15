import { ObokuErrorCode, toItemIdentity, toTopMostItems } from "@oboku/shared"
import {
  isSynologyDriveSessionApiError,
  SynologyDriveApiError,
  type SynologyDriveBrowseItem,
} from "@oboku/synology"
import type { TreeNode } from "../../../common/FileTreeView"
import { hasApiErrorCode } from "../../../errors/errors.shared"
import { type HttpApiClientWeb, useHttpClientApi } from "../../../http"
import type {
  LocationsTreePlugin,
  LocationWithItem,
} from "../../plugins/common/locationsTreePlugin"
import { useRequestSynologyDriveSession } from "./auth/auth"
import { toBrowseNodeId, toSynologyDriveNodes } from "./browsing/locations"
import {
  browseSynologyDrive,
  getSynologyDriveBrowseItem,
  type SynologyDriveSession,
} from "./client"
import { isSynologyDriveSessionError, toSynologyDriveUserError } from "./errors"

type SynologyDriveBrowseSession = {
  connectorId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyDriveSession
  rootItems: SynologyDriveBrowseItem[]
}

/**
 * Signs in to the NAS on each call, so that the tree never uses a session
 * that the NAS ended, and lists the top of Synology Drive.
 */
export const useConnectSynologyDrive = (
  options?: Parameters<typeof useRequestSynologyDriveSession>[0],
) => {
  const httpClientApi = useHttpClientApi()
  const requestSynologyDriveSession = useRequestSynologyDriveSession(options)

  return async function connectSynologyDrive(
    connectorId: string,
  ): Promise<SynologyDriveBrowseSession> {
    const session = await requestSynologyDriveSession({
      connectorId,
      forceRefresh: true,
    })
    const { items } = await browseSynologyDrive({ httpClientApi, session })

    return { connectorId, httpClientApi, session, rootItems: items }
  }
}

const isItemNotReadableError = (error: unknown) =>
  (error instanceof SynologyDriveApiError &&
    !isSynologyDriveSessionApiError(error)) ||
  hasApiErrorCode(error, ObokuErrorCode.ERROR_RESOURCE_NOT_FOUND)

const toLocationNode = ({
  location: fileId,
  item,
}: LocationWithItem<string, SynologyDriveBrowseItem>): TreeNode =>
  item
    ? { id: fileId, label: item.name, type: item.type, children: [] }
    : {
        id: fileId,
        label: `Not found: ${fileId}`,
        type: "file",
        isNotFound: true,
        children: [],
      }

/**
 * A library sync stores the file id of each location, so the tree reads each
 * one from the NAS. The tree shows the locations themselves at the top.
 */
export const synologyDriveLocationsTree: LocationsTreePlugin<
  SynologyDriveBrowseSession,
  string,
  SynologyDriveBrowseItem
> = {
  toPickerRoots: ({ rootItems }) => toSynologyDriveNodes(rootItems),
  loadFolder: async ({ httpClientApi, session }, nodeId) => {
    const { items } = await browseSynologyDrive({
      httpClientApi,
      nodeId: toBrowseNodeId(nodeId),
      session,
    })

    return toSynologyDriveNodes(items)
  },
  readLocation: ({ httpClientApi, session }, fileId) =>
    getSynologyDriveBrowseItem({ fileId, httpClientApi, session }).catch(
      function toNotFound(error: unknown) {
        if (!isItemNotReadableError(error)) throw error

        return undefined
      },
    ),
  toTreeRoots: (_session, locations) =>
    toTopMostItems(locations, ({ item }) => item?.path).map(toLocationNode),
  toNodeId: (fileId) => fileId,
  /** A library sync stores no type, so each location counts as a file. */
  toPickedLocation: (fileId) => ({ id: fileId, type: "file" }),
  toLocations: (picks) => picks.map((pick) => pick.id),
  directives: {
    toTarget: ({ connectorId }, fileId) =>
      toItemIdentity("synology-drive", { connectorId, fileId }),
    toNodeIdOfTarget: ({ connectorId }, target) =>
      target.connectorId === connectorId ? target.fileId : undefined,
  },
  isSessionError: isSynologyDriveSessionError,
  toUserError: toSynologyDriveUserError,
}
