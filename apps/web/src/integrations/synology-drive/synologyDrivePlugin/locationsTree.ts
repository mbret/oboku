import { toItemIdentity, toTopMostItems } from "@oboku/shared"
import type { SynologyDriveBrowseItem } from "@oboku/synology"
import type { UseMutation$Options } from "reactjrx"
import type { TreeNode } from "../../../common/FileTreeView"
import type {
  LocationsTreePlugin,
  LocationWithItem,
} from "../../plugins/common/locationsTreePlugin"
import {
  isSynologyItemNotReadableError,
  isSynologySessionError,
  toSynologyUserError,
} from "../../synology/errors"
import {
  type SynologyBrowseParams,
  type SynologyBrowseSession,
  useConnectSynology,
} from "../../synology/useConnectSynology"
import { synologyDriveSessionSource } from "./auth/auth"
import { toBrowseNodeId, toSynologyDriveNodes } from "./browsing/locations"
import { browseSynologyDrive, getSynologyDriveBrowseItem } from "./client"

type SynologyDriveRoot = {
  item: SynologyDriveBrowseItem
  /** The items at its top, which Everything covers. */
  items: SynologyDriveBrowseItem[]
}

/** My Drive and, if the NAS has team folders, Team Folders. */
type SynologyDriveBrowseSession = SynologyBrowseSession<SynologyDriveRoot[]>

/** My Drive and Team Folders, and the items in them. */
const listSynologyDriveRoots = async ({
  httpClientApi,
  session,
}: SynologyBrowseParams) => {
  const rootItems = await browseSynologyDrive({ httpClientApi, session })

  return Promise.all(
    rootItems.map(async function listRoot(item): Promise<SynologyDriveRoot> {
      const items = await browseSynologyDrive({
        httpClientApi,
        nodeId: item.id,
        session,
      })

      return { item, items }
    }),
  )
}

/**
 * Signs in to the NAS on each call, so that the tree never uses a session
 * that the NAS ended. Lists My Drive and Team Folders, and the items in them.
 */
export const useConnectSynologyDrive = (
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) =>
  useConnectSynology({
    listRoots: listSynologyDriveRoots,
    options,
    sessionSource: synologyDriveSessionSource,
  })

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
      return toSynologyDriveNodes(
        await browseSynologyDrive({
          httpClientApi,
          nodeId: toBrowseNodeId(nodeId),
          session,
        }),
      )
    },
    /** A library sync stores no type, so each location counts as a file. */
    toPickedLocation: (fileId) => ({ id: fileId, type: "file" }),
    toLocations: (picks) => picks.map((pick) => pick.id),
  },
  readLocation: ({ httpClientApi, session }, fileId) =>
    getSynologyDriveBrowseItem({ fileId, httpClientApi, session }).catch(
      function toNotFound(error: unknown) {
        if (!isSynologyItemNotReadableError(error)) throw error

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
