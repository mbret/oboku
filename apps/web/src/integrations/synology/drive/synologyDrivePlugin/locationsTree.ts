import type { I18n } from "@lingui/core"
import { toItemIdentity, toTopMostItems } from "@oboku/shared"
import type { SynologyDriveBrowseItem } from "@oboku/synology"
import type { UseMutation$Options } from "reactjrx"
import type { TreeNode } from "../../../../common/FileTreeView"
import {
  itemIdTreeBrowsingMembers,
  toItemIdLocationNode,
} from "../../../plugins/common/itemIdLocationsTree"
import type { LocationsTreePlugin } from "../../../plugins/common/locationsTreePlugin"
import {
  readSynologyLocationItem,
  synologyLocationsTreeMembers,
} from "../../common/locationsTree"
import {
  type SynologyBrowseParams,
  type SynologyBrowseSession,
  useConnectSynology,
} from "../../common/useConnectSynology"
import { synologyDriveSessionSource } from "./auth/auth"
import {
  loadSynologyDriveFolder,
  toSynologyDriveNodes,
} from "./browsing/locations"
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

const toGroupsWithItems = (
  { roots }: SynologyDriveBrowseSession,
  options: { i18n: I18n },
) =>
  roots.flatMap(function toGroupWithItems({ item, items }): TreeNode[] {
    return toSynologyDriveNodes([item], options).map(function withItems(group) {
      return { ...group, children: toSynologyDriveNodes(items, options) }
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
    ...itemIdTreeBrowsingMembers,
    toPickerRoots: ({ roots }, { i18n }) =>
      toSynologyDriveNodes(
        roots.map(({ item }) => item),
        { i18n },
      ),
    loadFolder: loadSynologyDriveFolder,
  },
  ...synologyLocationsTreeMembers,
  readLocation: function readDriveLocation({ httpClientApi, session }, fileId) {
    return readSynologyLocationItem(
      getSynologyDriveBrowseItem({ fileId, httpClientApi, session }),
    )
  },
  toTreeRoots: (session, locations, { everything, i18n }) =>
    everything
      ? toGroupsWithItems(session, { i18n })
      : toTopMostItems(locations, ({ item }) => item?.path).map(
          toItemIdLocationNode,
        ),
  directives: {
    toTarget: ({ connectorId }, fileId) =>
      toItemIdentity("synology-drive", { connectorId, fileId }),
    toNodeIdOfTarget: ({ connectorId }, target) =>
      target.connectorId === connectorId ? target.fileId : undefined,
  },
}
