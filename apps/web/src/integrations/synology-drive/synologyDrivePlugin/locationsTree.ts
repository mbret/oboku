import { ObokuErrorCode, toItemIdentity, toTopMostItems } from "@oboku/shared"
import {
  isSynologySessionApiError,
  SynologyApiError,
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
import { browseSynologyDrive, getSynologyDriveBrowseItem } from "./client"
import type { SynologyConnectorSession } from "../../synology/client"
import {
  isSynologySessionError,
  toSynologyUserError,
} from "../../synology/errors"

type SynologyDriveBrowseSession = {
  connectorId: string
  httpClientApi: HttpApiClientWeb
  session: SynologyConnectorSession
  /** My Drive and, if the NAS has team folders, Team Folders. */
  roots: SynologyDriveRoot[]
}

type SynologyDriveRoot = {
  item: SynologyDriveBrowseItem
  /** The items at its top, which Everything covers. */
  items: SynologyDriveBrowseItem[]
}

/**
 * Signs in to the NAS on each call, so that the tree never uses a session
 * that the NAS ended. Lists My Drive and Team Folders, and the items in them.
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
    const { items: rootItems } = await browseSynologyDrive({
      httpClientApi,
      session,
    })
    const roots = await Promise.all(
      rootItems.map(async function listRoot(item): Promise<SynologyDriveRoot> {
        const { items } = await browseSynologyDrive({
          httpClientApi,
          nodeId: item.id,
          session,
        })

        return { item, items }
      }),
    )

    return { connectorId, httpClientApi, session, roots }
  }
}

const isItemNotReadableError = (error: unknown) =>
  (error instanceof SynologyApiError && !isSynologySessionApiError(error)) ||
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

const toGroupsWithItems = ({ roots }: SynologyDriveBrowseSession) =>
  roots.flatMap(function toGroupWithItems({ item, items }): TreeNode[] {
    return toSynologyDriveNodes([item]).map(function withItems(group) {
      return { ...group, children: toSynologyDriveNodes(items) }
    })
  })

/**
 * A library sync stores the file id of each location, so the tree reads each
 * one from the NAS. The tree shows the locations themselves at the top. For
 * Everything, it shows My Drive and Team Folders as groups, open, with the
 * items at their top as the top of the library.
 */
export const synologyDriveLocationsTree: LocationsTreePlugin<
  SynologyDriveBrowseSession,
  string,
  SynologyDriveBrowseItem
> = {
  browsing: {
    type: "tree",
    toPickerRoots: ({ roots }) =>
      toSynologyDriveNodes(roots.map(({ item }) => item)),
    loadFolder: async ({ httpClientApi, session }, nodeId) => {
      const { items } = await browseSynologyDrive({
        httpClientApi,
        nodeId: toBrowseNodeId(nodeId),
        session,
      })

      return toSynologyDriveNodes(items)
    },
    /** A library sync stores no type, so each location counts as a file. */
    toPickedLocation: (fileId) => ({ id: fileId, type: "file" }),
    toLocations: (picks) => picks.map((pick) => pick.id),
  },
  readLocation: ({ httpClientApi, session }, fileId) =>
    getSynologyDriveBrowseItem({ fileId, httpClientApi, session }).catch(
      function toNotFound(error: unknown) {
        if (!isItemNotReadableError(error)) throw error

        return undefined
      },
    ),
  toTreeRoots: (session, locations, { everything }) =>
    everything
      ? toGroupsWithItems(session)
      : toTopMostItems(locations, ({ item }) => item?.path).map(toLocationNode),
  toNodeId: (fileId) => fileId,
  directives: {
    toTarget: ({ connectorId }, fileId) =>
      toItemIdentity("synology-drive", { connectorId, fileId }),
    toNodeIdOfTarget: ({ connectorId }, target) =>
      target.connectorId === connectorId ? target.fileId : undefined,
  },
  isSessionError: isSynologySessionError,
  toUserError: toSynologyUserError,
}
